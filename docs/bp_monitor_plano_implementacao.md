# BP Monitor — Plano de Implementação

**Versão 3.0 · Clínica/Consultório · Edge AI com YOLOv8 ONNX**  
Estimativa total: **10–13 semanas** para um desenvolvedor solo em tempo parcial.  
Siga as fases em ordem — cada uma tem pré-requisitos da anterior.

---

## Visão Geral das Fases

| Fase | Nome | Semanas | Depende de |
|---|---|---|---|
| 0 | Ambiente e infraestrutura base | 1 | — |
| 1 | Banco de dados e modelos | 1 | Fase 0 |
| 2 | Autenticação e autorização | 1–2 | Fase 1 |
| 3 | API core — medições e perfis | 1–2 | Fase 2 |
| 4 | Frontend base + fluxos de auth | 1–2 | Fase 2 |
| 5 | Pipeline OCR client-side | 2–3 | Modelos .onnx prontos |
| 6 | Dashboard, exportação e alertas | 1–2 | Fases 3 e 4 |
| 7 | Segurança, testes e deploy | 1 | Todas |

---

## Fase 0 — Ambiente e Infraestrutura Base

**Objetivo:** repositório funcionando, Docker Compose subindo todos os serviços, CI básico no ar.  
**Estimativa:** 1 semana

### 0.1 Repositório e estrutura de pastas

```
bp-monitor/
├── backend/          # FastAPI
├── frontend/         # Next.js
├── nginx/            # nginx.conf + certs
├── docker-compose.yml
├── docker-compose.dev.yml
└── .github/workflows/ci.yml
```

- [ ] Criar repositório Git com `.gitignore` adequado (nunca commitar `.env`, `*.onnx`, chaves PEM)
- [ ] Definir branch strategy: `main` (produção) + `develop` + feature branches

### 0.2 Docker Compose

- [ ] Serviço `postgres` — PostgreSQL 15, volume persistente, health check
- [ ] Serviço `redis` — Redis 7, volume persistente, sem exposição externa
- [ ] Serviço `fastapi` — Python 3.12, hot reload no dev, depende de postgres e redis healthy
- [ ] Serviço `nextjs` — Node 20, hot reload no dev
- [ ] Serviço `nginx` — proxy reverso, apenas no compose de produção
- [ ] Rede interna `bp-net`: postgres e redis acessíveis apenas pelos outros serviços

```yaml
# docker-compose.yml (estrutura mínima)
services:
  postgres:
    image: postgres:15
    environment:
      POSTGRES_DB: bpmonitor
      POSTGRES_USER: ${POSTGRES_USER}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
    volumes:
      - pgdata:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${POSTGRES_USER}"]
      interval: 5s
      retries: 5

  redis:
    image: redis:7-alpine
    volumes:
      - redisdata:/data

  fastapi:
    build: ./backend
    env_file: .env
    depends_on:
      postgres: { condition: service_healthy }
      redis:    { condition: service_started }

  nextjs:
    build: ./frontend
    env_file: .env.frontend
```

### 0.3 CI com GitHub Actions

- [ ] Workflow: lint Python (ruff), lint TypeScript (eslint), testes pytest no push para `develop`

```yaml
# .github/workflows/ci.yml
on: [push, pull_request]
jobs:
  backend:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:15
        env: { POSTGRES_PASSWORD: test, POSTGRES_DB: test }
        options: --health-cmd pg_isready --health-retries 5
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with: { python-version: '3.12' }
      - run: pip install -r backend/requirements.txt
      - run: ruff check backend/
      - run: pytest backend/tests/ -v
```

### 0.4 Variáveis de ambiente

- [ ] Criar `.env.example` com todas as variáveis listadas no RNF06 do documento de requisitos
- [ ] Gerar par de chaves RSA-2048 para JWT:

```bash
openssl genrsa -out private_key.pem 2048
openssl rsa -in private_key.pem -pubout -out public_key.pem
# Colocar conteúdo no .env como JWT_PRIVATE_KEY e JWT_PUBLIC_KEY
```

- [ ] Gerar chave CSRF: `python -c "import secrets; print(secrets.token_hex(32))"`

---

## Fase 1 — Banco de Dados e Modelos

**Objetivo:** schema completo versionado, migrations funcionando, seeds de teste.  
**Estimativa:** 1 semana

### 1.1 Setup SQLAlchemy + Alembic

```bash
cd backend
pip install sqlalchemy[asyncio] alembic asyncpg psycopg2-binary
alembic init alembic
```

- [ ] Configurar `alembic.ini` para usar `DATABASE_URL` do ambiente
- [ ] Configurar `env.py` do Alembic para importar os models do SQLAlchemy

### 1.2 Definir todos os models

- [ ] `User` — `id` (UUID PK), `email`, `password_hash`, `name`, `role` (enum: admin/patient), `verified`, `created_at`, `deleted_at`
- [ ] `AdminPatient` — `id`, `admin_id` (FK), `patient_id` (FK), `linked_at`, `unlinked_at`
- [ ] `Measurement` — `id` (UUID PK), `patient_id` (FK), `recorded_by` (FK), `systolic`, `diastolic`, `pulse`, `measured_at`, `arm`, `position`, `notes`, `source` (enum: manual/ocr), `created_at`
- [ ] `InviteToken` — `id`, `admin_id` (FK), `token_hash`, `used_at`, `expires_at`
- [ ] `RefreshToken` — `id`, `user_id` (FK), `token_hash`, `expires_at`, `revoked`
- [ ] `ConsentLog` — `id`, `user_id` (FK), `policy_version`, `ip_hash`, `consented_at`
- [ ] `AuditLog` — `id`, `actor_id` (FK), `action`, `resource_type`, `resource_id`, `ip_hash`, `created_at`

### 1.3 Migrations e índices

- [ ] Gerar migration inicial: `alembic revision --autogenerate -m "initial schema"`
- [ ] Adicionar índices manualmente na migration:

```python
# Índices críticos para performance
op.create_index('ix_measurements_patient_id', 'measurements', ['patient_id'])
op.create_index('ix_measurements_measured_at', 'measurements', ['measured_at'])
op.create_index('ix_users_email', 'users', ['email'], unique=True)
op.create_index('ix_admin_patient_admin_id', 'admin_patient', ['admin_id'])
op.create_index('ix_audit_log_actor_id', 'audit_log', ['actor_id'])
```

- [ ] Testar `alembic upgrade head` e `alembic downgrade -1` (rollback deve funcionar)
- [ ] Adicionar execução automática no startup do container FastAPI:

```python
# backend/main.py
from alembic.config import Config
from alembic import command

@app.on_event("startup")
async def run_migrations():
    alembic_cfg = Config("alembic.ini")
    command.upgrade(alembic_cfg, "head")
```

### 1.4 Seed de desenvolvimento

- [ ] Script `backend/seeds/dev_seed.py`: criar 1 admin + 3 pacientes + 20 medições de teste
- [ ] Executar via `docker compose exec fastapi python seeds/dev_seed.py`

---

## Fase 2 — Autenticação e Autorização

**Objetivo:** registro, login, JWT RS256, refresh token rotation, proteção brute-force, middleware de role.  
**Estimativa:** 1–2 semanas  
**⚠️ Bloqueante:** toda a API depende desta fase.

### 2.1 Dependências e configuração

```bash
pip install fastapi[all] python-jose[cryptography] passlib[argon2] \
            slowapi redis python-multipart
```

### 2.2 Serviço de autenticação

- [ ] `auth/password.py` — hash Argon2id com parâmetros `memory=65536, time=3, parallelism=2`
- [ ] Validação de política de senha: mínimo 10 chars, 1 maiúscula, 1 minúscula, 1 dígito, 1 especial
- [ ] `auth/jwt.py` — geração e verificação de tokens RS256 com `python-jose`
- [ ] Access token: payload `{user_id, exp}` — **sem role no token**
- [ ] Refresh token: UUID aleatório, hash SHA-256 armazenado no banco, `HttpOnly + Secure + SameSite=Strict`

### 2.3 Endpoints de autenticação

- [ ] `POST /auth/register` — cadastro com verificação de e-mail
- [ ] `POST /auth/verify-email` — confirmar token UUID enviado por e-mail
- [ ] `POST /auth/login` — retorna access token (JSON) + refresh token (cookie HttpOnly)
- [ ] `POST /auth/refresh` — rotaciona refresh token, emite novo access token
- [ ] `POST /auth/logout` — revoga refresh token no banco
- [ ] `POST /auth/forgot-password` — envia link com token HMAC-SHA256
- [ ] `POST /auth/reset-password` — valida token e atualiza senha

### 2.4 Rate limiting no login

```python
from slowapi import Limiter
from slowapi.util import get_remote_address

limiter = Limiter(key_func=get_remote_address, storage_uri=REDIS_URL)

@app.post("/auth/login")
@limiter.limit("10/15minutes")
async def login(request: Request, ...):
    ...
```

- [ ] Implementar contador de falhas por e-mail no Redis (chave: `login_fails:{email}`, TTL 15min)
- [ ] Após 5 falhas: bloquear por 15 min + enviar e-mail de alerta

### 2.5 Middleware de autorização

- [ ] `dependencies/auth.py` — extrai `user_id` do JWT, consulta role no banco, injeta em todas as rotas protegidas
- [ ] `get_current_user()` — dependência FastAPI reutilizável
- [ ] `require_admin()` — dependência que rejeita com 403 se role != admin
- [ ] `require_own_patient(patient_id)` — valida que admin está vinculado ao paciente

```python
async def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db)
) -> User:
    payload = verify_token(token)  # lança 401 se inválido
    user = await db.get(User, payload["user_id"])
    if not user or user.deleted_at:
        raise HTTPException(401)
    return user  # role vem do banco, nunca do token
```

### 2.6 Testes de autenticação

- [ ] Teste: login com senha errada retorna mesma resposta que e-mail inexistente
- [ ] Teste: rate limiting bloqueia após 10 tentativas
- [ ] Teste: refresh token inválido após logout
- [ ] Teste: paciente não consegue acessar rota de admin

---

## Fase 3 — API Core (Medições e Perfis)

**Objetivo:** CRUD de medições com autorização, perfis de usuário, vínculo admin-paciente, tokens de convite.  
**Estimativa:** 1–2 semanas

### 3.1 Esquema de autorização SQL

Implementar esta lógica em **todas** as queries de medição:

```python
# Para admin acessando paciente:
async def get_patient_measurements(
    patient_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    # Verificar vínculo
    link = await db.execute(
        select(AdminPatient).where(
            AdminPatient.admin_id == current_user.id,
            AdminPatient.patient_id == patient_id,
            AdminPatient.unlinked_at == None
        )
    )
    if not link.scalar_one_or_none():
        raise HTTPException(403)
    # Prosseguir com a query
```

### 3.2 Endpoints de medição

- [ ] `POST /measurements` — criar medição (validação fisiológica: sistólica > diastólica, ranges)
- [ ] `GET /measurements` — listar do próprio usuário (paginado, filtros de data/classificação)
- [ ] `GET /measurements/{id}` — detalhe de uma medição
- [ ] `PUT /measurements/{id}` — editar dentro de 10 minutos (`NOW() - created_at <= interval '10 minutes'`)
- [ ] `DELETE /measurements/{id}` — excluir (soft delete via `deleted_at`)
- [ ] `GET /patients/{patient_id}/measurements` — admin acessa medições de paciente vinculado

### 3.3 Classificação SBC automática

```python
def classificar_sbc(systolic: int, diastolic: int) -> str:
    if systolic < 90 or diastolic < 60:
        return "hipotensao"
    elif systolic < 120 and diastolic < 80:
        return "otima"
    elif systolic < 130 and diastolic < 85:
        return "normal"
    elif systolic < 140 and diastolic < 90:
        return "normal_alta"
    elif systolic < 160 and diastolic < 100:
        return "hipertensao_1"
    elif systolic < 180 and diastolic < 110:
        return "hipertensao_2"
    else:
        return "hipertensao_3"
```

### 3.4 Alerta clínico (Estágio 3)

- [ ] Após persistir medição, verificar se `systolic >= 180 OR diastolic >= 110`
- [ ] Se sim: buscar admin vinculado e enviar e-mail de alerta via SMTP assíncrono (não bloquear o response)
- [ ] Registrar alerta no `audit_log`

### 3.5 Vínculo admin-paciente

- [ ] `POST /admin/invite` — gerar token de convite UUID, salvar hash no banco, enviar e-mail com link
- [ ] `POST /patients/accept-invite/{token}` — validar token (expiração 72h), criar vínculo, retornar `HTTP 410` se expirado
- [ ] `GET /admin/patients` — listar pacientes vinculados com última medição e classificação
- [ ] `DELETE /admin/patients/{patient_id}` — desvincular (setar `unlinked_at`)

### 3.6 Perfis de usuário

- [ ] `GET /profile` — retornar dados do usuário atual
- [ ] `PUT /profile` — atualizar nome, CRM (validar `/^\d{4,6}\/[A-Z]{2}$/`), especialidade, telefone, data de nascimento
- [ ] Registrar alterações de perfil no `audit_log`

### 3.7 Audit log

- [ ] Implementar função `log_action(actor_id, action, resource_type, resource_id, ip, db)`
- [ ] Chamar em: login, logout, leitura de paciente, criação/edição/exclusão de medição, exportação, exclusão de conta

### 3.8 Testes da API

- [ ] Teste: paciente A não consegue editar medição do paciente B
- [ ] Teste: edição após 10 minutos retorna 403
- [ ] Teste: validação fisiológica rejeita sistólica <= diastólica
- [ ] Teste: admin sem vínculo retorna 403 ao acessar medições de paciente

---

## Fase 4 — Frontend Base + Fluxos de Auth

**Objetivo:** Next.js configurado, páginas de autenticação funcionando, estrutura de rotas protegidas, i18n.  
**Estimativa:** 1–2 semanas

### 4.1 Setup do projeto

```bash
npx create-next-app@14 frontend --typescript --tailwind --app
cd frontend
npm install next-intl @tanstack/react-query axios zod react-hook-form
```

### 4.2 Estrutura de rotas

```
app/
├── [locale]/
│   ├── layout.tsx           # Provider de i18n
│   ├── (auth)/
│   │   ├── login/page.tsx
│   │   ├── register/page.tsx
│   │   ├── forgot-password/page.tsx
│   │   └── verify-email/page.tsx
│   ├── (app)/               # Rotas protegidas
│   │   ├── layout.tsx       # Verificar JWT, redirecionar se não autenticado
│   │   ├── dashboard/page.tsx
│   │   ├── measurements/
│   │   │   ├── page.tsx     # Histórico
│   │   │   └── new/page.tsx # Nova medição (manual + OCR)
│   │   ├── patients/        # Só para admin
│   │   │   └── [id]/page.tsx
│   │   └── profile/page.tsx
```

### 4.3 Gerenciamento de autenticação

- [ ] `lib/auth.ts` — funções de login, logout, refresh do token
- [ ] Access token em memória (`useRef` ou Zustand) — **nunca em localStorage**
- [ ] Interceptor Axios para renovar token automaticamente antes de expirar (15min - 30s de margem)
- [ ] Middleware Next.js `middleware.ts` para redirecionar rotas protegidas sem token

```typescript
// middleware.ts
export function middleware(request: NextRequest) {
  const token = request.cookies.get('refresh_token')
  const isProtected = request.nextUrl.pathname.startsWith('/app')
  if (isProtected && !token) {
    return NextResponse.redirect(new URL('/login', request.url))
  }
}
```

### 4.4 Páginas de autenticação

- [ ] `/login` — formulário com validação Zod + react-hook-form
- [ ] `/register` — campos + checkbox de consentimento LGPD (obrigatório)
- [ ] `/verify-email` — tela de aguardo + reenvio de e-mail
- [ ] `/forgot-password` e `/reset-password`

### 4.5 i18n com next-intl

```bash
# Estrutura de mensagens
messages/
├── pt-BR.json
└── en-US.json
```

- [ ] Configurar `next-intl` com detecção automática via `Accept-Language`
- [ ] Traduzir todas as mensagens de erro de validação, labels e alertas
- [ ] Formatação de datas: `dd/MM/yyyy HH:mm` em pt-BR, `MM/dd/yyyy hh:mm a` em en-US

### 4.6 Componentes base

- [ ] Badge de classificação SBC com cores (verde → laranja → vermelho)
- [ ] Tabela paginada reutilizável
- [ ] Modal de confirmação reutilizável
- [ ] Layout com sidebar (links diferentes para admin e paciente)

---

## Fase 5 — Pipeline OCR Client-Side

**Objetivo:** câmera funcionando no browser, dois modelos ONNX rodando, detecção e confirmação de valores.  
**Estimativa:** 2–3 semanas  
**⚠️ Pré-requisito:** ter os arquivos `modelo_display.onnx` e `modelo_digitos.onnx` exportados (ver Seção 6 do documento de requisitos).

### 5.1 Exportar modelos para ONNX

Executar no computador com os modelos `.pt` (ver script completo no documento de requisitos):

```bash
pip install ultralytics onnx onnxruntime onnxsim
python exportar_modelos.py
# Gera: modelo_display.onnx (imgsz=640) e modelo_digitos.onnx (imgsz=320)
```

- [ ] Validar que `modelo_display.onnx` produz output idêntico ao `.pt` para 5 imagens de teste
- [ ] Validar `modelo_digitos.onnx` da mesma forma
- [ ] Copiar para `frontend/public/models/`

### 5.2 Instalar ONNX Runtime Web

```bash
npm install onnxruntime-web
```

- [ ] Copiar arquivos WASM do pacote para `public/`:

```bash
cp node_modules/onnxruntime-web/dist/*.wasm public/
```

### 5.3 Configurar headers COEP/COOP no Next.js

```javascript
// next.config.js — obrigatório para WASM SIMD funcionar
const nextConfig = {
  async headers() {
    return [{
      source: '/(.*)',
      headers: [
        { key: 'Cross-Origin-Opener-Policy',   value: 'same-origin' },
        { key: 'Cross-Origin-Embedder-Policy', value: 'require-corp' },
      ],
    }]
  },
}
```

### 5.4 Web Worker de inferência

Rodar os modelos em Web Worker para não bloquear a UI:

```typescript
// workers/ocr.worker.ts
import * as ort from 'onnxruntime-web'

let session1: ort.InferenceSession | null = null
let session2: ort.InferenceSession | null = null

self.onmessage = async (e) => {
  const { type, payload } = e.data

  if (type === 'INIT') {
    session1 = await ort.InferenceSession.create('/models/modelo_display.onnx')
    session2 = await ort.InferenceSession.create('/models/modelo_digitos.onnx')
    self.postMessage({ type: 'READY' })
  }

  if (type === 'INFER' && session1 && session2) {
    const result = await runPipeline(session1, session2, payload.imageData)
    self.postMessage({ type: 'RESULT', payload: result })
  }
}
```

### 5.5 Pipeline de inferência (dentro do Worker)

- [ ] Pré-processamento: redimensionar frame para 640×640, normalizar [0,1], transpor para NCHW Float32Array
- [ ] Inferência Modelo 1: `session1.run()` → filtrar detecções com `score >= 0.80` + NMS
- [ ] Crop da região do display com margem de 10px
- [ ] Pré-processamento do crop: redimensionar para 320×320, normalizar, transpor para NCHW
- [ ] Inferência Modelo 2: `session2.run()` → bounding boxes de dígitos 0–9
- [ ] Reconstrução do valor:
  - Filtrar `score >= 0.80`
  - Agrupar por coordenada Y → dois clusters (sistólica = Y menor, diastólica = Y maior)
  - Ordenar cada cluster por X → concatenar classes
  - Validar que sistólica > diastólica (se não, inverter clusters)
- [ ] Validação fisiológica nos ranges do RF02.2
- [ ] Lock: retornar resultado apenas se `score_médio >= 0.80` E validação passou

### 5.6 Cache dos modelos em IndexedDB

```typescript
// lib/modelCache.ts
async function loadOrCacheModel(url: string): Promise<ArrayBuffer> {
  const db = await openDB('bp-models', 1, {
    upgrade(db) { db.createObjectStore('models') }
  })
  const cached = await db.get('models', url)
  if (cached) return cached

  const response = await fetch(url)
  const buffer = await response.arrayBuffer()
  await db.put('models', buffer, url)
  return buffer
}
```

- [ ] Instalar `idb`: `npm install idb`
- [ ] Barra de progresso de download na primeira carga (usar `fetch` com `ReadableStream` para calcular %)

### 5.7 Componente de câmera e OCR

- [ ] `components/OCRCapture.tsx` — gerencia câmera, Worker, overlay e confirmação
- [ ] Overlay SVG sobre o vídeo com bounding box e semáforo de qualidade
- [ ] Timeout de 30 segundos → fallback automático para entrada manual
- [ ] Após lock: exibir valores em fonte grande + botões "Confirmar" e "Editar manualmente"
- [ ] Ao confirmar: enviar apenas `{systolic, diastolic, pulse, source: 'ocr'}` ao backend

### 5.8 Testes do pipeline OCR

- [ ] Testar com 10 fotos de medidores variados (boa luz, luz ruim, ângulo)
- [ ] Verificar que valores nunca são enviados ao servidor — apenas os números confirmados
- [ ] Testar fallback: desabilitar WASM no browser → deve aparecer entrada manual

---

## Fase 6 — Dashboard, Exportação e Alertas

**Objetivo:** gráficos, métricas, exportação CSV/PDF, e-mails transacionais funcionando.  
**Estimativa:** 1–2 semanas

### 6.1 Gráficos com Recharts

```bash
npm install recharts
```

- [ ] `components/charts/TimeSeriesChart.tsx` — linha sistólica (vermelho) + diastólica (azul) com faixas SBC ao fundo
- [ ] `components/charts/ClassificationPie.tsx` — pizza/donut por classificação
- [ ] `components/charts/WeeklyHeatmap.tsx` — intensidade por dia × hora

### 6.2 Métricas do dashboard

- [ ] Endpoint `GET /dashboard/stats?period=7d|30d|90d` retornando:

```json
{
  "systolic_avg": 128,
  "diastolic_avg": 82,
  "pulse_avg": 72,
  "trend_slope": -0.3,
  "classification_distribution": {"otima": 5, "normal": 12, ...},
  "critical_count": 2,
  "systolic_stddev": 8.4
}
```

- [ ] Cálculo de slope (tendência) com regressão linear simples no Python
- [ ] Ícone de tendência: `slope > 0.5` → ↑ subindo, `-0.5 <= slope <= 0.5` → → estável, `slope < -0.5` → ↓ caindo

### 6.3 Exportação CSV

- [ ] `lib/exportCsv.ts` — gerar CSV com BOM UTF-8 no cliente a partir dos dados carregados
- [ ] Notificar backend via `POST /audit/export` para registrar no `audit_log`

### 6.4 Exportação PDF

- [ ] Instalar WeasyPrint no container FastAPI: `pip install weasyprint`
- [ ] Template HTML/CSS do relatório em `backend/templates/report.html` (Jinja2)
- [ ] Endpoint `POST /reports/pdf` — validar autorização, renderizar template, retornar bytes do PDF
- [ ] Incluir no PDF: cabeçalho (paciente, médico, CRM, período), métricas resumidas, tabela de medições
- [ ] Registrar exportação no `audit_log`

### 6.5 E-mails transacionais

- [ ] Instalar `fastapi-mail`: `pip install fastapi-mail`
- [ ] Templates de e-mail (HTML simples):
  - [ ] Verificação de e-mail
  - [ ] Recuperação de senha
  - [ ] Convite de paciente
  - [ ] Alerta clínico (Estágio 3)
  - [ ] Alerta de tentativas de login suspeitas

### 6.6 Excluir conta (LGPD)

- [ ] `DELETE /account` — soft delete imediato, job agendado para exclusão física em 30 dias
- [ ] Registros de medição: anonimizar (nome/e-mail → hash irreversível) após 20 anos (não excluir — CFM)
- [ ] Oferecer exportação antes da exclusão com aviso explícito na UI

---

## Fase 7 — Segurança, Testes e Deploy

**Objetivo:** hardening de segurança, cobertura de testes críticos, Nginx + TLS, deploy em produção.  
**Estimativa:** 1 semana

### 7.1 Headers de segurança no Nginx

```nginx
# nginx/nginx.conf
add_header Strict-Transport-Security "max-age=63072000; includeSubDomains; preload" always;
add_header X-Frame-Options "DENY" always;
add_header X-Content-Type-Options "nosniff" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
add_header Permissions-Policy "camera=(self), microphone=(), geolocation=()" always;
add_header Cross-Origin-Opener-Policy "same-origin" always;
add_header Cross-Origin-Embedder-Policy "require-corp" always;
add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'self'; form-action 'self';" always;
```

### 7.2 TLS com Let's Encrypt

```bash
# No servidor VPS
apt install certbot python3-certbot-nginx
certbot --nginx -d seudominio.com.br

# Cron de renovação automática (obrigatório — expira em 90 dias)
echo "0 3 * * * certbot renew --quiet --deploy-hook 'nginx -s reload'" | crontab -
```

### 7.3 Proteção CSRF

- [ ] Implementar Double Submit Cookie no FastAPI:

```python
# middleware/csrf.py
class CSRFMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        if request.method in ("POST", "PUT", "PATCH", "DELETE"):
            cookie_token = request.cookies.get("csrf_token")
            header_token = request.headers.get("X-CSRF-Token")
            if not cookie_token or cookie_token != header_token:
                return JSONResponse({"detail": "CSRF validation failed"}, 403)
        return await call_next(request)
```

### 7.4 Testes de segurança

- [ ] **Isolamento de dados:** paciente A tenta acessar medição de paciente B → 403
- [ ] **Isolamento admin:** admin tenta acessar paciente de outro admin → 403
- [ ] **JWT manipulado:** alterar `user_id` no payload → 401
- [ ] **Trava temporal:** editar medição com 11 minutos → 403
- [ ] **Rate limiting:** 11 tentativas de login → bloqueio
- [ ] **CSRF:** POST sem header `X-CSRF-Token` → 403

### 7.5 Testes E2E com Playwright

```bash
npm install --save-dev @playwright/test
npx playwright install chromium
```

- [ ] Fluxo completo: cadastro → verificação de e-mail → login → medição manual → histórico → logout
- [ ] Fluxo OCR: câmera → detecção → confirmação → medição salva
- [ ] Fluxo admin: login como admin → ver lista de pacientes → exportar PDF de um paciente

### 7.6 Deploy inicial

- [ ] Build das imagens Docker e push para registry (GitHub Container Registry ou Docker Hub)
- [ ] `docker compose -f docker-compose.yml up -d` no VPS
- [ ] Verificar `alembic upgrade head` rodou no startup
- [ ] Testar todos os endpoints via `curl` ou Postman com token real
- [ ] Configurar backup diário do PostgreSQL:

```bash
# Cron de backup
0 2 * * * docker exec postgres pg_dump -U $POSTGRES_USER bpmonitor | gzip > /backups/bp_$(date +\%Y\%m\%d).sql.gz
# Manter apenas 30 dias
find /backups -name "bp_*.sql.gz" -mtime +30 -delete
```

---

## Checklist de Pré-Launch

Antes de usar com pacientes reais, verificar:

- [ ] Política de Privacidade publicada e acessível antes do cadastro
- [ ] Consentimento LGPD sendo coletado e registrado em `consent_logs`
- [ ] TLS funcionando e renovação automática configurada
- [ ] Backup diário do banco testado (fazer restore de teste)
- [ ] Rate limiting ativo no endpoint de login
- [ ] Audit log registrando todos os eventos críticos
- [ ] E-mail de alerta clínico (Estágio 3) testado com medição real
- [ ] Exportação de conta (LGPD) funcionando — testar criar conta, exportar dados, excluir
- [ ] Modelos ONNX validados com imagens reais de medidores da clínica

---

## Referências Rápidas

| Documento | Conteúdo |
|---|---|
| `bp_monitor_requisitos_v3_final.docx` | Requisitos completos com tabelas detalhadas |
| `bp_monitor_requisitos_v3.md` | Versão legível dos requisitos |
| Seção 6 do documento de requisitos | Script completo de exportação `.pt → .onnx` |
| RNF06 do documento de requisitos | Lista completa de variáveis de ambiente |

---

*BP Monitor — Plano de Implementação v1.0 · Gerado a partir do Documento de Requisitos v3.0*
