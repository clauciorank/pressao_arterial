#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
BACKEND="$ROOT/backend"
FRONTEND="$ROOT/frontend"
VENV="$ROOT/venv"

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; BLUE='\033[0;34m'; NC='\033[0m'

log()    { echo -e "${GREEN}[dev]${NC} $*"; }
warn()   { echo -e "${YELLOW}[dev]${NC} $*"; }
error()  { echo -e "${RED}[dev]${NC} $*"; }
section(){ echo -e "\n${BLUE}══════════════════════════════════════${NC}"; echo -e "${BLUE} $*${NC}"; echo -e "${BLUE}══════════════════════════════════════${NC}"; }

cleanup() {
  echo ""
  warn "Encerrando serviços..."
  [[ -n "${BACKEND_PID:-}" ]] && kill "$BACKEND_PID" 2>/dev/null || true
  [[ -n "${FRONTEND_PID:-}" ]] && kill "$FRONTEND_PID" 2>/dev/null || true
  wait 2>/dev/null || true
  log "Encerrado."
}
trap cleanup EXIT INT TERM

# ── Verificações ─────────────────────────────────────────────────────────────

section "Verificando dependências"

if [[ ! -f "$VENV/bin/activate" ]]; then
  error "venv não encontrado em $VENV"
  error "Crie com: python3 -m venv venv && pip install -r backend/requirements.txt"
  exit 1
fi
log "Python venv: OK"

source "$VENV/bin/activate"

if ! python -c "import fastapi" &>/dev/null; then
  warn "Instalando dependências Python..."
  pip install -r "$BACKEND/requirements.txt" -q
fi
log "Dependências Python: OK"

if ! command -v node &>/dev/null; then
  error "Node.js não encontrado."
  error "Instale com: curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash - && sudo apt-get install -y nodejs"
  exit 1
fi
log "Node.js: $(node --version)"

if [[ ! -d "$FRONTEND/node_modules" ]]; then
  warn "Instalando dependências npm (primeira vez, pode demorar)..."
  cd "$FRONTEND" && npm install -q
fi
log "Dependências npm: OK"

# ── Seed (apenas se banco não existe) ────────────────────────────────────────

DB_FILE="$BACKEND/bp_monitor.db"
if [[ ! -f "$DB_FILE" ]]; then
  section "Criando banco e dados de teste"
  cd "$BACKEND" && python seeds/dev_seed.py
fi

# ── Iniciar serviços ──────────────────────────────────────────────────────────

section "Iniciando serviços"

cd "$BACKEND"
uvicorn main:app --host 0.0.0.0 --port 8000 --reload \
  --log-level warning 2>&1 | sed "s/^/${BLUE}[backend]${NC} /" &
BACKEND_PID=$!
log "Backend iniciado (PID $BACKEND_PID)"

# Aguarda backend responder
echo -n "Aguardando backend ficar pronto"
for i in $(seq 1 20); do
  sleep 0.5
  if curl -s http://localhost:8000/docs > /dev/null 2>&1; then
    echo " ✓"
    break
  fi
  echo -n "."
  if [[ $i -eq 20 ]]; then
    echo ""
    error "Backend não respondeu após 10s"
    exit 1
  fi
done

cd "$FRONTEND"
npm run dev 2>&1 | sed "s/^/${GREEN}[frontend]${NC} /" &
FRONTEND_PID=$!
log "Frontend iniciado (PID $FRONTEND_PID)"

# ── URLs e credenciais ────────────────────────────────────────────────────────

section "Ambiente pronto"
echo ""
echo -e "  ${GREEN}Frontend:${NC}  http://localhost:3000"
echo -e "  ${BLUE}Backend:${NC}   http://localhost:8000"
echo -e "  ${BLUE}API Docs:${NC}  http://localhost:8000/docs"
echo ""
echo -e "  ${YELLOW}Credenciais de teste:${NC}"
echo -e "    Admin:    admin@bpmonitor.com  /  Admin@12345!"
echo -e "    Paciente: joao@exemplo.com     /  Paciente@12345!"
echo ""
echo -e "  Pressione ${RED}Ctrl+C${NC} para encerrar."
echo ""

wait
