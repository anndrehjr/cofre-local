import base64, hashlib, io, json, os, secrets
from datetime import datetime, timedelta, timezone
from typing import Optional

import pyotp, qrcode
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from cryptography.fernet import Fernet
from fastapi import Cookie, Depends, FastAPI, Header, HTTPException, Request, Response
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from pydantic import BaseModel, Field
from sqlalchemy import Boolean, DateTime, Integer, LargeBinary, String, Text, create_engine, delete, select
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

DATABASE_URL=os.environ["DATABASE_URL"]
FERNET=Fernet(os.environ["APP_ENCRYPTION_KEY"].encode())
COOKIE_SECURE=os.getenv("COOKIE_SECURE","true").lower()=="true"
DOMAIN=os.getenv("APP_DOMAIN","localhost")
SESSION_MINUTES=int(os.getenv("SESSION_TIMEOUT_MINUTES","15"))
ph=PasswordHasher()
engine=create_engine(DATABASE_URL,pool_pre_ping=True)
DB=sessionmaker(bind=engine,expire_on_commit=False)

class Base(DeclarativeBase): pass
class User(Base):
    __tablename__="users"
    id:Mapped[int]=mapped_column(primary_key=True)
    username:Mapped[str]=mapped_column(String(80),unique=True,index=True)
    password_hash:Mapped[str]=mapped_column(Text)
    totp_secret:Mapped[bytes]=mapped_column(LargeBinary)
    totp_enabled:Mapped[bool]=mapped_column(Boolean,default=False)
    failed_attempts:Mapped[int]=mapped_column(Integer,default=0)
    locked_until:Mapped[Optional[datetime]]=mapped_column(DateTime(timezone=True),nullable=True)
    created_at:Mapped[datetime]=mapped_column(DateTime(timezone=True),default=lambda:datetime.now(timezone.utc))
class Vault(Base):
    __tablename__="vaults"
    id:Mapped[int]=mapped_column(primary_key=True)
    user_id:Mapped[int]=mapped_column(unique=True,index=True)
    salt:Mapped[str]=mapped_column(Text)
    verifier_json:Mapped[str]=mapped_column(Text)
    vault_json:Mapped[str]=mapped_column(Text)
    updated_at:Mapped[datetime]=mapped_column(DateTime(timezone=True),default=lambda:datetime.now(timezone.utc))
class WebSession(Base):
    __tablename__="sessions"
    id_hash:Mapped[str]=mapped_column(String(64),primary_key=True)
    user_id:Mapped[int]=mapped_column(index=True)
    stage:Mapped[str]=mapped_column(String(20))
    csrf_hash:Mapped[Optional[str]]=mapped_column(String(64),nullable=True)
    expires_at:Mapped[datetime]=mapped_column(DateTime(timezone=True))
    last_activity:Mapped[datetime]=mapped_column(DateTime(timezone=True))
class RecoveryCode(Base):
    __tablename__="recovery_codes"
    id:Mapped[int]=mapped_column(primary_key=True)
    user_id:Mapped[int]=mapped_column(index=True)
    code_hash:Mapped[str]=mapped_column(String(64))
    used_at:Mapped[Optional[datetime]]=mapped_column(DateTime(timezone=True),nullable=True)
class SecurityEvent(Base):
    __tablename__="security_events"
    id:Mapped[int]=mapped_column(primary_key=True)
    user_id:Mapped[Optional[int]]=mapped_column(nullable=True)
    event_type:Mapped[str]=mapped_column(String(50))
    source_ip:Mapped[str]=mapped_column(String(80))
    success:Mapped[bool]=mapped_column(Boolean)
    created_at:Mapped[datetime]=mapped_column(DateTime(timezone=True),default=lambda:datetime.now(timezone.utc))

Base.metadata.create_all(engine)
app=FastAPI(title="Cofre Local API",docs_url=None,redoc_url=None,openapi_url=None)
app.add_middleware(TrustedHostMiddleware,allowed_hosts=[DOMAIN,"localhost","127.0.0.1","cofre-bk"])

class SetupIn(BaseModel): username:str=Field(min_length=3,max_length=80); password:str=Field(min_length=12,max_length=256); salt:str; verifier:dict; vault:dict
class LoginIn(BaseModel): username:str; password:str
class CodeIn(BaseModel): code:str=Field(min_length=6,max_length=32)
class VaultIn(BaseModel): vault:dict

def db():
    with DB() as s: yield s
def digest(v:str)->str:return hashlib.sha256(v.encode()).hexdigest()
def client_ip(r:Request)->str:return r.client.host if r.client else "unknown"
def event(s:Session,r:Request,t:str,ok:bool,uid=None):s.add(SecurityEvent(user_id=uid,event_type=t,source_ip=client_ip(r),success=ok))
def make_session(s:Session,uid:int,stage:str,response:Response):
    raw=secrets.token_urlsafe(48); now=datetime.now(timezone.utc)
    ws=WebSession(id_hash=digest(raw),user_id=uid,stage=stage,expires_at=now+timedelta(minutes=5 if stage!="full" else SESSION_MINUTES),last_activity=now)
    s.add(ws); response.set_cookie("cofre_session",raw,httponly=True,secure=COOKIE_SECURE,samesite="strict",max_age=SESSION_MINUTES*60,path="/")
    return ws
def current(r:Request,response:Response,cofre_session:Optional[str]=Cookie(None),s:Session=Depends(db)):
    if not cofre_session: raise HTTPException(401,"Sessão necessária")
    ws=s.get(WebSession,digest(cofre_session)); now=datetime.now(timezone.utc)
    if not ws or ws.expires_at.replace(tzinfo=timezone.utc)<=now: raise HTTPException(401,"Sessão expirada")
    ws.last_activity=now
    if ws.stage=="full": ws.expires_at=now+timedelta(minutes=SESSION_MINUTES)
    s.commit(); return ws
def require_full(ws:WebSession=Depends(current)):
    if ws.stage!="full": raise HTTPException(403,"Segundo fator necessário")
    return ws
def require_csrf(ws:WebSession=Depends(require_full),x_csrf_token:Optional[str]=Header(None)):
    if not x_csrf_token or not secrets.compare_digest(digest(x_csrf_token),ws.csrf_hash or ""): raise HTTPException(403,"CSRF inválido")
    return ws
def qr_data(uri:str)->str:
    img=qrcode.make(uri); out=io.BytesIO(); img.save(out,format="PNG")
    return "data:image/png;base64,"+base64.b64encode(out.getvalue()).decode()
def issue_full(s:Session,ws:WebSession):
    csrf=secrets.token_urlsafe(32);ws.stage="full";ws.csrf_hash=digest(csrf);ws.expires_at=datetime.now(timezone.utc)+timedelta(minutes=SESSION_MINUTES);return csrf
def enrollment_payload(s:Session,u:User):
    secret=FERNET.decrypt(u.totp_secret).decode();codes=[secrets.token_hex(5).upper() for _ in range(8)]
    s.execute(delete(RecoveryCode).where(RecoveryCode.user_id==u.id))
    for code in codes:s.add(RecoveryCode(user_id=u.id,code_hash=digest(code)))
    uri=pyotp.TOTP(secret).provisioning_uri(name=u.username,issuer_name="Cofre Local")
    return {"enrollment_required":True,"qr":qr_data(uri),"secret":secret,"recovery_codes":codes}
def vault_payload(s:Session,u:User,csrf:str):
    v=s.scalar(select(Vault).where(Vault.user_id==u.id))
    return {"csrf":csrf,"username":u.username,"mfa_enabled":u.totp_enabled,"salt":v.salt,"verifier":json.loads(v.verifier_json),"vault":json.loads(v.vault_json)}

@app.get("/api/health")
def health():return {"status":"ok"}
@app.get("/api/status")
def status(s:Session=Depends(db)):return {"configured":s.scalar(select(User.id).limit(1)) is not None}
@app.post("/api/setup")
def setup(p:SetupIn,r:Request,response:Response,s:Session=Depends(db)):
    if s.scalar(select(User.id).limit(1)):raise HTTPException(409,"Configuração já concluída")
    secret=pyotp.random_base32();u=User(username=p.username.strip(),password_hash=ph.hash(p.password),totp_secret=FERNET.encrypt(secret.encode()))
    s.add(u);s.flush();s.add(Vault(user_id=u.id,salt=p.salt,verifier_json=json.dumps(p.verifier),vault_json=json.dumps(p.vault)))
    ws=make_session(s,u.id,"full",response);csrf=issue_full(s,ws);event(s,r,"setup_completed",True,u.id);s.commit()
    return {"csrf":csrf,"mfa_enabled":False}
@app.post("/api/setup/verify")
def setup_verify(p:CodeIn,r:Request,ws:WebSession=Depends(current),s:Session=Depends(db)):
    if ws.stage!="enroll":raise HTTPException(403,"Etapa inválida")
    u=s.get(User,ws.user_id);secret=FERNET.decrypt(u.totp_secret).decode()
    if not pyotp.TOTP(secret).verify(p.code,valid_window=1):event(s,r,"totp_enroll_failed",False,u.id);s.commit();raise HTTPException(401,"Código inválido")
    u.totp_enabled=True;csrf=issue_full(s,ws);event(s,r,"totp_enabled",True,u.id);s.commit();return {"csrf":csrf}
@app.post("/api/auth/login")
def login(p:LoginIn,r:Request,response:Response,s:Session=Depends(db)):
    u=s.scalar(select(User).where(User.username==p.username.strip())); now=datetime.now(timezone.utc)
    if u and u.locked_until and u.locked_until.replace(tzinfo=timezone.utc)>now:raise HTTPException(429,"Tente novamente mais tarde")
    try:
        if not u: ph.verify(ph.hash("dummy-password-value"),p.password)
        else: ph.verify(u.password_hash,p.password)
    except VerifyMismatchError:
        if u:
            u.failed_attempts+=1
            if u.failed_attempts>=5:u.locked_until=now+timedelta(minutes=min(30,2**(u.failed_attempts-5)))
        event(s,r,"login_failed",False,u.id if u else None);s.commit();raise HTTPException(401,"Usuário ou senha inválidos")
    u.failed_attempts=0;u.locked_until=None
    if not u.totp_enabled:
        ws=make_session(s,u.id,"full",response);csrf=issue_full(s,ws);payload=vault_payload(s,u,csrf);event(s,r,"login_success_password_only",True,u.id);s.commit();return payload
    make_session(s,u.id,"mfa",response);event(s,r,"password_valid",True,u.id);s.commit();return {"mfa_required":True}
@app.post("/api/auth/mfa")
def mfa(p:CodeIn,r:Request,ws:WebSession=Depends(current),s:Session=Depends(db)):
    if ws.stage!="mfa":raise HTTPException(403,"Etapa inválida")
    u=s.get(User,ws.user_id);secret=FERNET.decrypt(u.totp_secret).decode();ok=pyotp.TOTP(secret).verify(p.code,valid_window=1)
    if not ok:
        rc=s.scalar(select(RecoveryCode).where(RecoveryCode.user_id==u.id,RecoveryCode.code_hash==digest(p.code.upper()),RecoveryCode.used_at.is_(None)))
        if rc:rc.used_at=datetime.now(timezone.utc);ok=True
    if not ok:event(s,r,"mfa_failed",False,u.id);s.commit();raise HTTPException(401,"Código inválido")
    csrf=issue_full(s,ws);payload=vault_payload(s,u,csrf);event(s,r,"login_success",True,u.id);s.commit();return payload
@app.post("/api/mfa/setup")
def mfa_setup(r:Request,ws:WebSession=Depends(require_csrf),s:Session=Depends(db)):
    u=s.get(User,ws.user_id)
    if u.totp_enabled:raise HTTPException(409,"A autenticação em dois fatores já está ativa")
    u.totp_secret=FERNET.encrypt(pyotp.random_base32().encode());payload=enrollment_payload(s,u);event(s,r,"totp_setup_started",True,u.id);s.commit();return payload
@app.post("/api/mfa/enable")
def mfa_enable(p:CodeIn,r:Request,ws:WebSession=Depends(require_csrf),s:Session=Depends(db)):
    u=s.get(User,ws.user_id)
    if u.totp_enabled:raise HTTPException(409,"A autenticação em dois fatores já está ativa")
    secret=FERNET.decrypt(u.totp_secret).decode()
    if not pyotp.TOTP(secret).verify(p.code,valid_window=1):event(s,r,"totp_enable_failed",False,u.id);s.commit();raise HTTPException(401,"Código inválido")
    u.totp_enabled=True;event(s,r,"totp_enabled",True,u.id);s.commit();return {"ok":True,"mfa_enabled":True}
@app.get("/api/vault")
def get_vault(ws:WebSession=Depends(require_full),s:Session=Depends(db)):
    v=s.scalar(select(Vault).where(Vault.user_id==ws.user_id));return {"salt":v.salt,"verifier":json.loads(v.verifier_json),"vault":json.loads(v.vault_json)}
@app.put("/api/vault")
def put_vault(p:VaultIn,r:Request,ws:WebSession=Depends(require_csrf),s:Session=Depends(db)):
    v=s.scalar(select(Vault).where(Vault.user_id==ws.user_id));v.vault_json=json.dumps(p.vault);v.updated_at=datetime.now(timezone.utc);event(s,r,"vault_updated",True,ws.user_id);s.commit();return {"ok":True}
@app.post("/api/auth/logout")
def logout(r:Request,response:Response,cofre_session:Optional[str]=Cookie(None),s:Session=Depends(db)):
    if cofre_session:
        ws=s.get(WebSession,digest(cofre_session))
        if ws:s.delete(ws);s.commit()
    response.delete_cookie("cofre_session",path="/");return {"ok":True}
