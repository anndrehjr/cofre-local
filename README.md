<div align="center">

# 🔐 Cofre Local

### Seu gerenciador de senhas pessoal, com cofre cifrado e acesso em dois fatores.

Guarde credenciais, gere senhas fortes e acesse tudo por um painel simples. O conteúdo do cofre é cifrado no navegador antes de ir para o servidor.

![Painel do Cofre Local](docs/screenshots/02-painel.png)

</div>

> **Projeto pessoal, sem auditoria externa.** Todos os dados das capturas de tela são **fictícios**. Leia [Segurança e limites](#segurança-e-limites) antes de usar com senhas reais.

## O problema que resolve

Senhas espalhadas em bloco de notas, planilhas e mensagens são fáceis de perder e de vazar. O Cofre Local centraliza as credenciais em um cofre que **você hospeda**, sem entregá-las a um serviço de terceiros.

## O que ele faz

| | |
|---|---|
| ![Senhas](docs/screenshots/03-senhas.png) | **Senhas.** Cadastro, edição, exclusão, busca e filtro por categoria. As senhas ficam mascaradas; é possível ver ou copiar quando precisar. |
| ![Nova credencial](docs/screenshots/04-nova-credencial.png) | **Nova credencial.** Serviço, usuário, categoria, senha com medidor de força, URL e observações. |
| ![Gerador](docs/screenshots/05-gerador-de-senhas.png) | **Gerador de senhas.** Tamanho de 8 a 64, tipos de caracteres e quantidade exata de números e símbolos, com `crypto.getRandomValues`. |
| ![Configurações](docs/screenshots/06-configuracoes.png) | **Configurações.** Bloqueio por inatividade, backup e restauração do cofre cifrado e ativação do segundo fator (TOTP). |

Também: 12 categorias iniciais (e categorias próprias), atividade recente, atalho de busca e layout responsivo.

<img src="docs/screenshots/07-celular.png" width="260" alt="Cofre no celular" />

## Como funciona

1. **Primeiro acesso:** você cria o usuário e a senha principal. Não existe usuário nem senha padrão.
2. **Cofre cifrado no navegador:** os registros são cifrados com **AES-256-GCM**; a chave é derivada da senha principal com **PBKDF2-SHA-256 (310.000 iterações)** e um *salt* aleatório. O servidor guarda apenas o texto cifrado.
3. **Login:** a senha principal é verificada no servidor com **Argon2id**. Com o segundo fator ativo, é pedido um código **TOTP** (ou um código de recuperação de uso único).
4. **Sessão:** cookie `HttpOnly`, `SameSite=Strict` e `Secure`, com expiração por inatividade e proteção **CSRF** em toda gravação.
5. **Bloqueio de força bruta:** a partir de 5 falhas a conta é bloqueada por tempo crescente (até 30 minutos). Eventos de segurança (login, falhas, alterações) ficam registrados com o IP.

## Tecnologias

| Camada | Tecnologia |
|---|---|
| Front-end | HTML, CSS e JavaScript puro (WebCrypto), servido por nginx |
| API | Python 3.13, FastAPI, SQLAlchemy 2, Argon2 (`argon2-cffi`), `cryptography` (Fernet), `pyotp` |
| Banco | PostgreSQL 16 |
| Execução | Docker Compose (nginx + API + PostgreSQL em rede interna) |

## Executar localmente (sem Docker)

Testado no Windows com Python 3.13 e PostgreSQL 16. Requisitos: Python 3.11+ e um PostgreSQL acessível.

```bash
# 1) Banco: crie um banco vazio chamado "cofre" no seu PostgreSQL
#    (exemplo: createdb -h 127.0.0.1 -U postgres cofre)

# 2) Dependências da API
python -m venv .venv
.venv/Scripts/python -m pip install -r Cofre-BK/requirements.txt     # Linux/macOS: .venv/bin/python

# 3) API (em um terminal)
cd Cofre-BK
export DATABASE_URL="postgresql+psycopg://USUARIO:SENHA@127.0.0.1:5432/cofre"
export APP_ENCRYPTION_KEY="$(../.venv/Scripts/python -c 'from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())')"
export COOKIE_SECURE=false APP_DOMAIN=localhost      # só para teste local por http
../.venv/Scripts/python -m uvicorn app.main:app --host 127.0.0.1 --port 8000

# 4) Front + proxy de desenvolvimento (em outro terminal, na raiz do projeto)
.venv/Scripts/python scripts/dev_server.py 8085
```

Abra <http://127.0.0.1:8085>, crie o usuário e a senha principal e comece a usar. No PowerShell, troque `export VAR=valor` por `$env:VAR="valor"`.

`APP_ENCRYPTION_KEY` cifra o segredo TOTP no banco: **guarde-a**, pois sem ela o segundo fator não pode ser lido.

## Executar com Docker Compose

> Não foi executado no ambiente de desenvolvimento deste repositório (sem Docker); segue o mesmo desenho do uso em produção.

```bash
cp .env.example .env     # preencha POSTGRES_PASSWORD e APP_ENCRYPTION_KEY
docker compose up -d --build
```

O front fica em `http://127.0.0.1:8085` (porta `COFRE_PORT`). Para uso real, publique atrás de um proxy com **HTTPS**, defina `APP_DOMAIN` com o seu domínio e `COOKIE_SECURE=true`.

## Variáveis de ambiente

| Variável | Para que serve |
|---|---|
| `DATABASE_URL` | Conexão SQLAlchemy com o PostgreSQL |
| `APP_ENCRYPTION_KEY` | Chave Fernet que protege o segredo TOTP no banco |
| `APP_DOMAIN` | Domínio aceito na checagem de `Host` (padrão `localhost`) |
| `COOKIE_SECURE` | `true` (padrão) exige HTTPS; `false` só para teste local |
| `SESSION_TIMEOUT_MINUTES` | Expiração da sessão por inatividade (padrão 15) |

## Segurança e limites

- O servidor **nunca vê os registros em texto claro**: o banco guarda apenas o conteúdo cifrado (conferido no banco de testes). Porém a **senha principal é enviada ao servidor no login** (para a verificação Argon2id) e também deriva a chave do cofre. Por isso, exponha o serviço somente com **HTTPS** e prefira restringir o acesso (VPN ou lista de IPs).
- Um script malicioso na mesma origem ou uma extensão comprometida do navegador pode ler o cofre enquanto ele está desbloqueado.
- Não há recuperação da senha principal: sem ela, o cofre cifrado não pode ser aberto. Faça backups em **Configurações → Exportar backup**.
- Código sem auditoria de segurança independente. Use por sua conta e risco.

## Estrutura

```
Cofre-BK/       API FastAPI (app/main.py) e Dockerfile
Cofre-front/    Interface (public/) e nginx.conf
scripts/        dev_server.py: front + proxy para rodar sem Docker
docs/screenshots/   Capturas (dados fictícios)
docker-compose.yml, .env.example
```
