# BP Monitor — Documento de Requisitos de Software

**Versão 3.0 · Clínica e Consultório · Edge AI 100% client-side**  
Stack: `Next.js 14` · `FastAPI` · `PostgreSQL` · `YOLOv8 ONNX`  
Infra: VPS auto-hospedado · Docker Compose

---

## Sumário

1. [Visão Geral](#1-visão-geral)
2. [Modelo de Usuários e Autorização](#2-modelo-de-usuários-e-autorização)
3. [Requisitos Funcionais](#3-requisitos-funcionais)
   - [RF01 — Autenticação e Gestão de Contas](#rf01--autenticação-e-gestão-de-contas)
   - [RF02 — Registro de Medição](#rf02--registro-de-medição)
   - [RF03 — Captura de Vídeo e OCR Client-Side](#rf03--captura-de-vídeo-e-ocr-client-side-edge-ai)
   - [RF04 — Edição com Trava Temporal](#rf04--edição-de-registros-com-trava-temporal)
   - [RF05 — Histórico, Dashboards e Relatórios](#rf05--histórico-dashboards-e-relatórios)
   - [RF06 — Exportação de Dados](#rf06--exportação-de-dados)
4. [Segurança e Proteção de Dados](#4-segurança-e-proteção-de-dados)
5. [Desempenho, Infraestrutura e Operação](#5-desempenho-infraestrutura-e-operação)
6. [Guia: Exportar Modelos YOLOv8 para ONNX](#6-guia-exportar-modelos-yolov8-para-onnx)
7. [Glossário](#7-glossário)

---

## 1. Visão Geral

O BP Monitor é uma aplicação web/PWA para uso em clínicas e consultórios médicos que permite registrar medições de pressão arterial via input manual ou captura de vídeo com OCR processado integralmente no navegador do usuário (Edge AI). **Nenhuma imagem ou frame de câmera é transmitido ao servidor** — apenas os valores numéricos validados chegam ao backend.

### 1.1 Perfil de Uso

| Aspecto | Definição |
|---|---|
| Contexto | Clínica ou consultório médico de pequeno/médio porte |
| Perfil admin | Médico ou secretária — gerencia múltiplos pacientes |
| Perfil paciente | Paciente vinculado — registra as próprias medições |
| Volume esperado | Dezenas a poucas centenas de pacientes por instância |
| Idiomas no MVP | Português (pt-BR) — inglês (en-US) na próxima iteração |
| Infraestrutura | VPS próprio com Docker Compose (auto-hospedado) |
| Dados tratados | Dados sensíveis de saúde — LGPD Art. 11 + CFM Res. 1821/2007 |

### 1.2 Stack e Decisões Técnicas Consolidadas

| Camada | Tecnologia | Decisão / Justificativa |
|---|---|---|
| Frontend | Next.js 14 (App Router) + Tailwind | SSR, SEO, ecossistema React maduro |
| Backend | FastAPI (Python 3.12+) | Performance, tipagem, OpenAPI automático |
| Banco de dados | PostgreSQL 15+ + SQLAlchemy 2 + Alembic | ACID, migrations versionadas, UUID nativo |
| Autenticação | JWT RS256 + HttpOnly Cookies | Stateless, resistente a XSS |
| OCR — Modelo 1 | YOLOv8 exportado para ONNX (~6 MB) | Localiza display do medidor no frame |
| OCR — Modelo 2 | YOLOv8 exportado para ONNX (~6 MB) | Detecta dígitos 0–9 na região recortada |
| OCR — Runtime | ONNX Runtime Web (WebAssembly) | Inferência 100% client-side, zero frame enviado |
| Gráficos | Recharts | Leve, responsivo, SSR-compatível |
| PDF Export | WeasyPrint (servidor) | Gráficos e paginação de qualidade |
| i18n | next-intl | pt-BR no MVP, estrutura pronta para en-US |
| Rate limiting | slowapi + Redis | Brute-force no login |
| Secrets | Variáveis de ambiente + Docker secrets | Zero credenciais em código |
| Testes | Pytest + Playwright | Backend unitário + E2E crítico |
| CI/CD | GitHub Actions | Lint, testes, build automatizados |

---

## 2. Modelo de Usuários e Autorização

> **Regra de ouro:** um admin só acessa dados dos seus próprios pacientes. Um paciente só acessa os seus próprios dados. Role nunca é lida do JWT — sempre consultada no banco via middleware a cada request.

### 2.1 Roles e Permissões

| Ação | Admin (médico/secretária) | Paciente |
|---|---|---|
| Criar conta própria | Sim (auto-cadastro) | Sim (ou criado pelo admin) |
| Convidar/criar pacientes | Sim | Não |
| Ver lista de pacientes próprios | Sim | Não |
| Ver histórico de paciente vinculado | Sim | Não (somente o próprio) |
| Registrar medição para paciente | Sim | Somente para si mesmo |
| Editar medição (janela 10 min) | Sim, para seus pacientes | Sim, para si mesmo |
| Exportar dados de paciente | Sim (PDF/CSV) | Sim (somente os próprios) |
| Excluir conta de paciente | Não — paciente exclui a própria conta | Sim |
| Acessar dashboard agregado da clínica | Sim (seus pacientes) | Não |
| Gerenciar outros admins | Não — fora do escopo do MVP | Não |

### 2.2 Vínculo Admin-Paciente

- Um admin pode ter N pacientes vinculados.
- Um paciente pode estar vinculado a apenas um admin (1:N unidirecional no MVP).
- Vínculo criado por: **(a)** admin cria a conta do paciente diretamente, ou **(b)** paciente se cadastra com código de convite gerado pelo admin.
- **Código de convite:** token UUID de uso único com validade de 72 horas.
- Sem vínculo ativo, o paciente pode usar o sistema normalmente — seus dados ficam em estado "sem clínica" até ser vinculado.
- **Token expirado:** endpoint retorna `HTTP 410 Gone` com mensagem orientando o paciente a solicitar novo convite ao médico. O admin pode gerar novo token a qualquer momento — o token anterior é invalidado automaticamente. Tokens não utilizados são removidos por job diário após a expiração de 72 horas.

### 2.3 Schema de Banco — Tabelas Principais

| Tabela | Colunas Principais | Notas |
|---|---|---|
| `users` | `id` (UUID PK), `email`, `password_hash`, `name`, `role` (enum: admin\|patient), `verified`, `created_at`, `deleted_at` | Soft delete para LGPD |
| `admin_patient` | `id`, `admin_id` (FK), `patient_id` (FK), `linked_at`, `unlinked_at` | Vínculo auditado |
| `measurements` | `id` (UUID PK), `patient_id` (FK), `recorded_by` (FK), `systolic`, `diastolic`, `pulse`, `measured_at`, `arm`, `position`, `notes`, `source` (enum: manual\|ocr), `created_at` | `recorded_by` distingue quem registrou |
| `invite_tokens` | `id`, `admin_id` (FK), `token_hash`, `used_at`, `expires_at` | Token de convite |
| `refresh_tokens` | `id`, `user_id` (FK), `token_hash`, `expires_at`, `revoked` | Rotação de JWT |
| `consent_logs` | `id`, `user_id` (FK), `policy_version`, `ip_hash`, `consented_at` | LGPD — IP hasheado, não em claro |
| `audit_log` | `id`, `actor_id` (FK), `action`, `resource_type`, `resource_id`, `ip_hash`, `created_at` | Acesso a dados de saúde — CFM |

> **⚠️ Audit log é obrigatório para contexto clínico.** O CFM (Resolução 1821/2007) e a LGPD exigem rastreabilidade de acesso a dados de saúde. Registrar: quem acessou, qual dado, quando e de qual IP (hasheado — não armazenar IP em claro). Eventos mínimos: login, logout, leitura de histórico de paciente, criação/edição/exclusão de medição, exportação de dados, exclusão de conta.

---

## 3. Requisitos Funcionais

---

### RF01 — Autenticação e Gestão de Contas

#### RF01.1 Cadastro

- Campos: nome completo, e-mail, senha, role (admin ou paciente).
- **Política de senha:** mínimo 10 caracteres, ao menos 1 maiúscula, 1 minúscula, 1 dígito, 1 especial.
- **Hash:** Argon2id — `memory=64MB`, `iterations=3`, `parallelism=2` (padrão OWASP 2024).
- Verificação de e-mail obrigatória: token UUID de uso único, validade 24h. Conta não verificada não faz login.
- Consentimento LGPD coletado no cadastro com caixa individual para: **(a)** tratamento de dados de saúde, **(b)** comunicações por e-mail. Registrar versão da política + timestamp + IP hasheado.

#### RF01.2 Login, Sessão e JWT

- **Access token:** JWT RS256, validade 15 minutos, payload: `user_id`, `exp` (somente). Role **nunca** incluída no token — consultada no banco via middleware a cada request, evitando tokens com permissão desatualizada caso o role do usuário seja alterado.
- **Refresh token:** validade 7 dias, `HttpOnly + Secure + SameSite=Strict`, rotacionado a cada uso (refresh token rotation).
- Logout invalida o refresh token no servidor (`refresh_tokens.revoked = true`).
- Role nunca vem do JWT nem do cliente — é lida do banco a cada request via middleware de autorização usando o `user_id` do token.

#### RF01.3 Proteção Brute-Force

- Rate limiting: **10 tentativas por IP / 15 minutos** no endpoint `POST /auth/login` (slowapi + Redis).
- 5 falhas consecutivas para o mesmo e-mail: bloqueio de 15 minutos + e-mail de alerta ao usuário.
- Resposta de erro **idêntica** para "e-mail não encontrado" e "senha incorreta" — evitar enumeração de usuários.

#### RF01.4 Recuperação de Senha

- Fluxo: usuário informa e-mail → link com token HMAC-SHA256 enviado (validade 1 hora, uso único).
- Resposta da API é idêntica independentemente de o e-mail existir.
- Nova senha deve cumprir a política de RF01.1 e não pode ser igual à senha atual.

#### RF01.5 Exclusão de Conta (LGPD — Direito ao Esquecimento)

- Paciente pode solicitar exclusão própria nas configurações de conta.
- Admin pode desvincular paciente; exclusão da conta do paciente é sempre ato do próprio paciente.
- Exclusão lógica imediata (`deleted_at = now()`). Exclusão física de dados pessoais em até 30 dias via job agendado.
- **Exceção CFM:** registros de prontuário devem ser retidos por 20 anos (Res. 1821/2007). Nesses casos, **anonimizar** em vez de excluir: remover nome e e-mail, substituir por hash irreversível, manter valores clínicos.
- Exportação de dados (RF06) deve ser oferecida antes da exclusão com aviso explícito.

---

### RF02 — Registro de Medição

#### RF02.1 Campos

| Campo | Tipo | Validação | Obrigatório |
|---|---|---|---|
| Sistólica (mmHg) | Inteiro | 60 a 300 | Sim |
| Diastólica (mmHg) | Inteiro | 30 a 200 | Sim |
| Pulso (bpm) | Inteiro | 30 a 250 | Não |
| Data e Hora | datetime-local | Não futura; padrão: agora | Sim |
| Braço | Enum | esquerdo / direito | Não |
| Posição | Enum | sentado / deitado / em pé | Não |
| Notas | Texto | Máx 500 chars | Não |
| Origem | Enum (auto) | `manual` / `ocr` — preenchido pelo sistema | Auto |

#### RF02.2 Validações Fisiológicas e Classificação SBC

- Sistólica > diastólica — erro bloqueante.
- Diferença sistólica − diastólica > 150 mmHg — aviso não bloqueante.
- Classificação automática exibida após salvar (Sociedade Brasileira de Cardiologia):

| Classificação | Sistólica (mmHg) | Diastólica (mmHg) |
|---|---|---|
| Hipotensão | < 90 | < 60 |
| Ótima | < 120 | < 80 |
| Normal | 120–129 | 80–84 |
| Normal-alta | 130–139 | 85–89 |
| Hipertensão Estágio 1 | 140–159 | 90–99 |
| Hipertensão Estágio 2 | 160–179 | 100–109 |
| Hipertensão Estágio 3 | ≥ 180 | ≥ 110 |

---

### RF03 — Captura de Vídeo e OCR Client-Side (Edge AI)

> **Pipeline 100% client-side com dois modelos YOLOv8 exportados para ONNX.**  
> Nenhum frame de câmera é transmitido ao servidor em qualquer etapa.  
> — Modelo 1: localiza a região do display no frame completo.  
> — Modelo 2: detecta dígitos individuais (classes 0–9) na região recortada.  
> — Reconstrução: ordenar bounding boxes por coordenada X crescente e concatenar as classes.  
> — Runtime: ONNX Runtime Web (WebAssembly), 100% no navegador.

#### RF03.1 Exportação dos Modelos `.pt` → `.onnx`

Consultar a [Seção 6](#6-guia-exportar-modelos-yolov8-para-onnx) para o script completo. Parâmetros obrigatórios:

```python
model.export(
    format='onnx',
    opset=12,       # máximo compatível com ONNX Runtime Web 1.17+
    simplify=True,  # reduz grafo, melhora performance no browser
    dynamic=False,  # input de tamanho fixo — obrigatório para ONNX Runtime Web
    half=False,     # FP16 não suportado em todos os browsers
)
```

#### RF03.2 Pipeline de Inferência no Navegador

Executar em **Web Worker** (recomendado) para não bloquear a UI:

1. **Inicialização:** carregar `modelo1.onnx` e `modelo2.onnx` via ONNX Runtime Web na primeira abertura. Cachear em IndexedDB para evitar redownload.
2. **Captura:** `getUserMedia({ video: { facingMode: 'environment', width: 1280, height: 720 } })`.
3. **Pré-processamento frame** (Canvas API): redimensionar para 640×640, normalizar pixels para [0,1], transpor para NCHW `(1, 3, 640, 640)` como `Float32Array`.
4. **Inferência Modelo 1:** `session1.run()` → array de bounding boxes com scores de confiança.
5. **Filtro:** manter detecções com `score >= 0.80` + NMS. Não reduzir abaixo de `0.75` para contexto clínico.
6. **Crop:** recortar a região do display com margem de 10 px.
7. **Pré-processamento crop:** redimensionar para 320×320, normalizar, transpor para NCHW `(1, 3, 320, 320)`.
8. **Inferência Modelo 2:** `session2.run()` → bounding boxes de dígitos com classes 0–9.
9. **Reconstrução:** filtrar detecções com `score >= 0.80`, ordenar por X crescente, concatenar classes.
10. **Parsing:**
    - Se o Modelo 2 tiver classes separadas `systolic_digit` / `diastolic_digit` → usar diretamente.
    - Caso use apenas classe `digit` (0–9) → agrupar por faixa de coordenada Y em dois clusters (Y menor = sistólica, Y maior = diastólica). Se sistólica ≤ diastólica, inverter clusters. Registrar no log qual heurística foi aplicada.
11. **Validação fisiológica:** checar se valores estão dentro dos ranges de RF02.2.
12. **Lock:** exibir resultado fixo para confirmação apenas se `score médio >= 0.80` **E** validação fisiológica passou.
13. **Confirmação:** usuário valida (e edita se necessário) antes de enviar ao backend — apenas os valores numéricos.

#### RF03.3 Feedback Visual em Tempo Real

- Overlay no vídeo: bounding box verde ao redor do display quando detectado com confiança suficiente.
- Semáforo de qualidade: 🔴 não detectado / 🟡 detectando / 🟢 pronto para confirmar.
- Mensagens contextuais: "Aponte para o display do medidor", "Aproxime mais", "Segure firme", "Melhore a iluminação".
- Preview dos valores detectados em fonte grande em tempo real.
- **Fallback automático:** se OCR não travar em 30 segundos, oferecer entrada manual.

#### RF03.4 Carregamento e Cache dos Modelos

- Primeira carga: download de `modelo1.onnx` + `modelo2.onnx` (~12 MB total).
- Cache em **IndexedDB** — sem redownload nas visitas seguintes.
- **Service Worker** serve os `.onnx` do cache (suporte offline).
- Barra de progresso de download por modelo na primeira carga.
- Se ONNX Runtime Web não for suportado: mensagem clara + redirecionamento para entrada manual.

#### RF03.5 Compatibilidade de Navegadores

| Requisito | Mínimo suportado |
|---|---|
| WebAssembly + SIMD | Chrome 91+, Firefox 90+, Safari 16.4+, Edge 91+ |
| ONNX Runtime Web 1.17+ | Requer os navegadores acima |
| getUserMedia (câmera) | Chrome 53+, Firefox 36+, Safari 11+ |
| IndexedDB (cache modelos) | Suporte universal em navegadores modernos |
| iOS (iPhone/iPad) | Safari apenas — Chrome/Firefox no iOS usam WebKit, suportado |

---

### RF04 — Edição de Registros com Trava Temporal

- Janela de edição: **10 minutos** após a criação, validado **exclusivamente no servidor**.
- Frontend exibe relógio regressivo — apenas UX, não é a fonte de verdade.
- **Lógica no backend:** `NOW() AT TIME ZONE 'UTC' - created_at <= interval '10 minutes'`. Rejeita com `HTTP 403` se expirado.
- Admin pode editar medições dos seus pacientes dentro da mesma janela de 10 minutos.
- Campos editáveis: todos, exceto `measured_at` (imutável após criação) e `source` (imutável).
- Toda edição é registrada no `audit_log` com o ID do editor.

---

### RF05 — Histórico, Dashboards e Relatórios

#### RF05.1 Visão do Paciente — Histórico Individual

- Listagem paginada (20 por página), ordenação por data decrescente como padrão.
- Filtros: intervalo de datas, classificação SBC, braço.
- Cada linha: data/hora, sistólica, diastólica, pulso, classificação (badge colorido), origem (manual/OCR), registrado por (nome).
- Ações: editar (se dentro de 10 min), excluir (com confirmação modal).

#### RF05.2 Visão do Admin — Lista de Pacientes

- Tabela de pacientes vinculados com: nome, último registro (data), última classificação, total de medições.
- Busca por nome ou e-mail do paciente.
- Clicar num paciente abre o histórico individual (mesma tela de RF05.1).
- Dashboard agregado: total de pacientes, % com hipertensão estágio 1+ no último mês.

#### RF05.3 Métricas do Dashboard Individual

| Métrica | Cálculo | Período |
|---|---|---|
| Média sistólica / diastólica | Média aritmética | 7, 30 e 90 dias |
| Tendência | Slope de regressão linear — ↑ / → / ↓ | 30 dias |
| Distribuição por classificação SBC | Contagem por categoria (gráfico pizza) | Período selecionado |
| Leituras críticas (Est. 2+) | Contagem e percentual | 30 dias |
| Variabilidade sistólica | Desvio padrão | 30 dias |
| Pulso médio | Média aritmética | 7 e 30 dias |

#### RF05.4 Gráficos

- **Série temporal:** linha com pontos para sistólica (vermelho) e diastólica (azul), faixas de referência coloridas por classificação SBC ao fundo.
- **Distribuição:** pizza/donut com percentual por classificação.
- **Heatmap semanal:** intensidade de medições por dia da semana × hora do dia.
- Biblioteca: **Recharts** — responsivo, sem dependências nativas, compatível com SSR do Next.js.

#### RF05.5 — Alertas Clínicos

Para contexto clínico, o sistema deve notificar o admin vinculado quando um paciente registrar leitura crítica, permitindo intervenção rápida.

- **Gatilho:** medição classificada como Hipertensão Estágio 3 (`sistólica >= 180` OU `diastólica >= 110`).
- **Canal:** e-mail ao admin vinculado, enviado imediatamente após persistência no backend.
- **Conteúdo:** nome do paciente, valores registrados (sistólica/diastólica/pulso), data/hora e link direto para o histórico do paciente.
- Incluir no e-mail: *"Este é um alerta automático do sistema. Avalie o paciente clinicamente."*
- Admin pode desabilitar alertas por paciente nas configurações do vínculo.
- Todos os alertas enviados são registrados no `audit_log`.

---

### RF-P — Perfil de Usuário

#### Admin

- **Campos:** nome completo (obrigatório), CRM (opcional), especialidade (opcional), telefone (opcional).
- **Validação do CRM:** regex `/^\d{4,6}\/[A-Z]{2}$/` se preenchido (ex: `123456/SP`). Aviso não bloqueante se inválido — campo opcional, mas afeta a credibilidade do relatório PDF clínico.

#### Paciente

- **Campos:** nome completo (obrigatório), data de nascimento (opcional — usada para calcular idade no PDF), telefone (opcional).

Todos os campos de perfil são editáveis a qualquer momento. Alterações são registradas no `audit_log`.

---

### RF06 — Exportação de Dados

#### RF06.1 CSV

- Gerado **no cliente** a partir dos dados já carregados na sessão.
- Colunas: `data_hora`, `sistolica`, `diastolica`, `pulso`, `classificacao`, `braco`, `posicao`, `notas`, `origem`, `registrado_por`.
- Encoding UTF-8 com BOM para compatibilidade com Excel pt-BR.
- Admin pode exportar CSV de qualquer paciente vinculado. Exportação registrada no `audit_log`.

#### RF06.2 PDF

- Gerado **no servidor** (WeasyPrint via `POST /reports/pdf`).
- Conteúdo: cabeçalho com nome do paciente, médico responsável, CRM, período; sumário de métricas; gráficos; tabela de registros.
- Parâmetros: `patient_id`, `date_from`, `date_to`. Backend valida que o solicitante é o próprio paciente ou o admin vinculado.
- Limite de 12 meses por exportação. Volumes maiores via CSV.
- Exportação registrada no `audit_log` — essencial para LGPD e CFM.

---

## 4. Segurança e Proteção de Dados

---

### RNF01 — Isolamento e Autorização

**Regra de ouro:** toda query de medição inclui condição de autorização no SQL — nunca confiar em ID vindo do corpo da requisição.

```sql
-- Paciente acessando os próprios dados:
WHERE m.patient_id = :uid_from_jwt

-- Admin acessando dados de paciente:
WHERE m.patient_id = :patient_id
  AND EXISTS (
    SELECT 1 FROM admin_patient ap
    WHERE ap.admin_id  = :uid_from_jwt
      AND ap.patient_id = :patient_id
      AND ap.unlinked_at IS NULL
  )
```

- Todos os recursos usam **UUID v4** como chave pública — nunca IDs sequenciais.
- Role nunca vem do JWT nem do cliente — lida do banco via middleware de autorização.
- Ao servidor chegam apenas: `systolic` (int), `diastolic` (int), `pulse` (int|null), `source='ocr'`. Nenhum frame de câmera.

---

### RNF02 — Segurança de Comunicação e Headers HTTP

| Header HTTP | Valor |
|---|---|
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains; preload` |
| `X-Frame-Options` | `DENY` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(self), microphone=(), geolocation=()` |
| `Cross-Origin-Opener-Policy` | `same-origin` |
| `Cross-Origin-Embedder-Policy` | `require-corp` (necessário para WASM SIMD / ONNX) |

#### Content Security Policy

> **⚠️ ONNX Runtime Web requer `wasm-unsafe-eval` — configurar corretamente ou o OCR falha silenciosamente.**  
> O ONNX Runtime Web compila modelos em WebAssembly em tempo de execução, o que exige esta diretiva em `script-src`. Sem ela, o OCR é bloqueado pelo navegador sem mensagem de erro visível.  
> `COEP: require-corp` e `COOP: same-origin` também são obrigatórios para habilitar WASM SIMD.

```
Content-Security-Policy:
  default-src 'self';
  script-src  'self' 'wasm-unsafe-eval';
  style-src   'self' 'unsafe-inline';
  img-src     'self' data: blob:;
  media-src   'self' blob:;
  connect-src 'self';
  worker-src  'self' blob:;
  frame-ancestors 'none';
  base-uri    'self';
  form-action 'self';
```

#### Proteção CSRF

- `HttpOnly + SameSite=Strict` já mitiga a maioria dos ataques CSRF.
- Para robustez adicional: **Double Submit Cookie Pattern** — token aleatório em cookie acessível ao JS, validado no header `X-CSRF-Token` em todas as mutações (`POST`, `PUT`, `PATCH`, `DELETE`).

---

### RNF03 — Conformidade LGPD (Nível Clínico)

> **⚠️ Contexto clínico eleva o nível de obrigações LGPD.**  
> Clínicas processam dados de saúde de pacientes (Art. 11 LGPD) sob relação contratual de serviço de saúde.  
> **Base legal:** Art. 11, II, f — proteção da saúde em procedimento realizado por profissional da área.  
> **Recomendado:** indicar um DPO (Encarregado de Dados) mesmo que informal.  
> **CFM Res. 1821/2007:** prontuários devem ser retidos por mínimo de **20 anos** — isso sobrepõe o direito ao esquecimento da LGPD para registros clínicos.

#### RNF03.1 Consentimento e Base Legal

- Coletar consentimento explícito e granular no cadastro (Art. 8 LGPD).
- Política de Privacidade em linguagem simples, acessível antes do cadastro, versionada.
- Registrar: `user_id`, versão da política, timestamp UTC, IP hasheado (SHA-256 — não armazenar IP em claro).

#### RNF03.2 Direitos do Titular

| Direito (LGPD Art. 18) | Implementação no Sistema |
|---|---|
| Acesso (I) | Dashboard e histórico completo sempre disponível para o próprio usuário |
| Correção (III) | Edição dentro da janela de 10 minutos (RF04) |
| Eliminação (VI) | Exclusão com anonimização de registros clínicos (retenção CFM 20 anos) |
| Portabilidade (V) | Exportação CSV e PDF de todos os próprios dados (RF06) |
| Revogação do consentimento (Art. 8 §5) | Opção nas configurações — implica encerramento de conta |
| Informação sobre compartilhamento (VII) | Política de Privacidade: dados não são compartilhados com terceiros |

#### RNF03.3 Retenção e Exclusão de Dados

| Tipo de Dado | Retenção | Ação após Prazo |
|---|---|---|
| Dados pessoais (nome, e-mail) | Até exclusão de conta | Exclusão física em 30 dias |
| Registros de medição (prontuário) | **20 anos** (CFM Res. 1821/2007) | Anonimizar: remover nome/e-mail, manter valores clínicos |
| Logs de auditoria | 12 meses | Anonimizar IP, arquivar |
| Refresh tokens | 7 dias ou logout | Exclusão automática |
| Backups | 30 dias | Rotação automática, criptografados |

---

## 5. Desempenho, Infraestrutura e Operação

---

### RNF04 — Metas de Desempenho

| Métrica | Meta | Observação |
|---|---|---|
| Latência API (p95) | < 300 ms | Exceto `/reports/pdf` |
| Geração de PDF | < 15 s | Para até 12 meses de dados |
| LCP (First Load) | < 2.5 s | Conexão 4G |
| Download dos modelos ONNX | < 8 s | Conexão 4G, ~12 MB total |
| Inferência OCR por frame | < 200 ms | Dispositivos modernos — Modelo 1 + 2 |
| Disponibilidade | 99,5% mensal | ~3,6h downtime/mês aceitável |
| Backup do banco | Diário | Retido 30 dias, testado mensalmente |

### RNF05 — Docker Compose e Serviços

- **Serviços:** `nginx` (proxy reverso + TLS), `nextjs`, `fastapi`, `postgres`, `redis`.
- Rede interna Docker isolada: `postgres` e `redis` não expostos externamente.
- **Nginx:** termina TLS (Let's Encrypt via Certbot), adiciona headers de segurança, roteia `/api/*` → fastapi e `/*` → nextjs.
- **Renovação automática obrigatória:** certificados Let's Encrypt expiram em 90 dias.

```bash
# Cron job diário de renovação (adicionar ao crontab do servidor)
0 3 * * * certbot renew --quiet --deploy-hook "nginx -s reload"
```

- Variáveis de ambiente via `.env` (não commitado) + Docker secrets para credenciais críticas.
- Health checks em todos os serviços: `postgres`, `redis`, `fastapi`.
- Migrations Alembic executadas automaticamente no startup do container: `alembic upgrade head`.

### RNF06 — Variáveis de Ambiente Críticas

| Variável | Descrição | Obrigatório |
|---|---|---|
| `JWT_PRIVATE_KEY` | Chave privada RSA-2048 para assinar tokens (PEM) | Sim |
| `JWT_PUBLIC_KEY` | Chave pública RSA-2048 correspondente (PEM) | Sim |
| `DATABASE_URL` | `postgresql+asyncpg://user:pass@postgres/dbname` | Sim |
| `REDIS_URL` | `redis://redis:6379/0` | Sim |
| `SMTP_HOST` / `SMTP_PORT` | Servidor SMTP para e-mails transacionais | Sim |
| `SMTP_USER` / `SMTP_PASSWORD` | Credenciais SMTP | Sim |
| `CORS_ORIGINS` | `https://seudominio.com.br` | Sim |
| `SECRET_CSRF_KEY` | Chave aleatória para Double Submit CSRF | Sim |
| `ARGON2_MEMORY_COST` | `64000` (64 MB) | Sim |
| `ONNX_MODEL1_PATH` | Caminho para `modelo_display.onnx` no servidor | Sim |
| `ONNX_MODEL2_PATH` | Caminho para `modelo_digitos.onnx` no servidor | Sim |

### RNF07 — Estratégia de Testes

| Tipo | Ferramenta | Cenários Críticos |
|---|---|---|
| Unitário backend | Pytest | Autenticação, autorização cross-user, validações fisiológicas, trava de 10 min |
| Integração backend | Pytest + HTTPX | Endpoints completos com banco de teste |
| E2E | Playwright | Cadastro, login, registro OCR, exportação PDF, exclusão de conta |
| Segurança | Pytest | Paciente A não acessa dados de Paciente B; admin não acessa pacientes de outro admin |
| Modelo ONNX | Pytest + onnxruntime | Output do `.onnx` idêntico ao `.pt` para N imagens de referência |

---

## 6. Guia: Exportar Modelos YOLOv8 para ONNX

Esta seção documenta o processo de exportação dos modelos `.pt` treinados para o formato `.onnx` compatível com ONNX Runtime Web. **Executar no computador onde os modelos estão armazenados.**

### 6.1 Pré-requisitos

```bash
pip install ultralytics onnx onnxruntime onnxsim

# Verificar versão Ultralytics >= 8.0.0
python -c "import ultralytics; print(ultralytics.__version__)"
```

### 6.2 Exportação

```python
from ultralytics import YOLO
import onnx
from onnxsim import simplify

def exportar_para_web(caminho_pt, imgsz):
    caminho_onnx = caminho_pt.replace('.pt', '.onnx')
    model = YOLO(caminho_pt)
    model.export(
        format='onnx',
        opset=12,       # máximo compatível com ONNX Runtime Web 1.17+
        simplify=True,  # reduz grafo para melhor performance no browser
        dynamic=False,  # input de tamanho fixo — obrigatório para ONNX Runtime Web
        imgsz=imgsz,
        half=False,     # FP16 não suportado em todos os browsers
    )
    # Simplificar novamente com onnxsim para garantir compatibilidade máxima
    model_onnx = onnx.load(caminho_onnx)
    model_sim, check = simplify(model_onnx)
    assert check, 'Simplificação falhou'
    onnx.save(model_sim, caminho_onnx)
    print(f'Exportado: {caminho_onnx}')

exportar_para_web('modelo_display.pt', 640)  # Modelo 1 — detector de display
exportar_para_web('modelo_digitos.pt',  320)  # Modelo 2 — detector de dígitos (crop menor)
```

### 6.3 Validação do Modelo Exportado

```python
import onnxruntime as ort
import numpy as np

def validar_onnx(caminho_onnx, imgsz):
    sess = ort.InferenceSession(caminho_onnx)
    input_name = sess.get_inputs()[0].name
    dummy = np.random.rand(1, 3, imgsz, imgsz).astype(np.float32)
    outputs = sess.run(None, {input_name: dummy})
    print(f'{caminho_onnx}: OK — output shape: {outputs[0].shape}')

validar_onnx('modelo_display.onnx', 640)
validar_onnx('modelo_digitos.onnx', 320)
```

### 6.4 Deploy

- Após validação, copiar os `.onnx` para `public/models/` no Next.js.
- Servir estaticamente pelo Nginx com:
  ```
  Cache-Control: public, max-age=31536000, immutable
  ```
- Ao atualizar um modelo, **renomear o arquivo** (ex: `modelo_display_v2.onnx`) para evitar cache stale nos clientes.

---

## 7. Glossário

| Termo | Definição |
|---|---|
| ONNX | Open Neural Network Exchange — formato aberto para modelos de ML interoperável entre frameworks |
| ONNX Runtime Web | Biblioteca Microsoft para rodar modelos ONNX no navegador via WebAssembly |
| YOLOv8 | You Only Look Once v8 — arquitetura de detecção de objetos da Ultralytics |
| NMS | Non-Maximum Suppression — algoritmo para remover bounding boxes redundantes |
| NCHW | Formato de tensor: Number, Channels, Height, Width — padrão do ONNX Runtime |
| Edge AI | Inferência de IA no dispositivo do usuário, sem enviar dados ao servidor |
| opset | Versão do conjunto de operações ONNX — opset 12 é o máximo compatível com ONNX Runtime Web |
| `wasm-unsafe-eval` | Diretiva CSP necessária para compilar modelos ONNX em WebAssembly no navegador |
| COEP / COOP | Cross-Origin headers necessários para habilitar WASM SIMD e SharedArrayBuffer |
| CFM Res. 1821/2007 | Resolução do Conselho Federal de Medicina — retenção mínima de prontuários: 20 anos |
| LGPD Art. 11 | Artigo sobre tratamento de dados pessoais sensíveis, incluindo dados de saúde |
| DPO | Data Protection Officer — Encarregado de Dados indicado pela organização (LGPD Art. 41) |
| Argon2id | Algoritmo de hashing de senhas recomendado pelo OWASP — resistente a ataques de GPU e side-channel |
| JWT RS256 | JSON Web Token assinado com RSA-2048 — chave privada assina, chave pública verifica |
| Soft delete | Exclusão lógica: registro marcado como deletado (`deleted_at`) mas mantido no banco |
| Alembic | Ferramenta de migrations de schema para SQLAlchemy — controle de versão do banco de dados |
| WeasyPrint | Biblioteca Python para geração de PDF a partir de HTML/CSS — usada para relatórios |
| Refresh token rotation | A cada uso do refresh token, um novo é emitido e o anterior é invalidado |
| Double Submit Cookie | Padrão de proteção CSRF: token em cookie + header validados em conjunto pelo servidor |

---

*BP Monitor — Documento de Requisitos v3.0 · Clínica/Consultório · Edge AI com YOLOv8 ONNX · LGPD Nível Clínico · CFM Res. 1821/2007*
