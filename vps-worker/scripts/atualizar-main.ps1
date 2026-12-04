# Acompanha origin/main neste clone e reinicia a tarefa PlanejaWorker.
# Nao altera .env, nao apaga arquivo e nao faz reset.
# A tarefa agendada do Windows chama este arquivo. O site no Pages nao passa por aqui.

$ErrorActionPreference = "Stop"
$env:GIT_TERMINAL_PROMPT = "0"

$repo = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$worker = Join-Path $repo "vps-worker"
$data = Join-Path $worker "data"
New-Item -ItemType Directory -Force -Path $data | Out-Null
$log = Join-Path $data "atualizacao.log"
$lock = Join-Path $data "atualizacao.lock"

function Write-Log([string]$message) {
  $line = "{0} {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $message
  Add-Content -Path $log -Value $line -Encoding utf8
}

if (Test-Path $lock) {
  $age = (Get-Date) - (Get-Item $lock).LastWriteTime
  if ($age.TotalMinutes -lt 30) {
    Write-Log "outra atualizacao ainda esta em andamento"
    exit 0
  }
}

Set-Content -Path $lock -Value $PID -Encoding ascii
$stopped = $false
$failed = $false

try {
  Set-Location $repo
  $branch = (git rev-parse --abbrev-ref HEAD).Trim()
  if ($LASTEXITCODE -ne 0) { throw "git rev-parse falhou" }
  if ($branch -ne "main") {
    Write-Log "o clone esta em $branch; a tarefa so avanca a main"
    $failed = $true
    return
  }

  $dirty = git status --porcelain
  if ($LASTEXITCODE -ne 0) { throw "git status falhou" }
  if ($dirty) {
    Write-Log "copia local tem alteracao; pull nao executado"
    $failed = $true
    return
  }

  git fetch origin main
  if ($LASTEXITCODE -ne 0) { throw "git fetch falhou" }

  $local = (git rev-parse HEAD).Trim()
  $remote = (git rev-parse origin/main).Trim()
  if ($local -eq $remote) {
    Write-Log "ja esta na main $local"
    return
  }

  git merge-base --is-ancestor HEAD origin/main
  if ($LASTEXITCODE -ne 0) {
    Write-Log "a main nao e um avanco direto a partir de $local; pull nao executado"
    $failed = $true
    return
  }

  $deps = git diff --name-only HEAD origin/main -- vps-worker/package.json vps-worker/package-lock.json
  Write-Log "parando PlanejaWorker para receber $remote"
  schtasks /End /TN PlanejaWorker | Out-Null
  Start-Sleep -Seconds 2
  $stopped = $true

  git merge --ff-only origin/main
  if ($LASTEXITCODE -ne 0) { throw "git merge falhou" }

  if ($deps) {
    Push-Location $worker
    try {
      npm ci --omit=dev
      if ($LASTEXITCODE -ne 0) {
        Write-Log "npm ci falhou; o worker sobe com o node_modules anterior"
      } else {
        Write-Log "dependencias do worker reinstaladas"
      }
    } finally {
      Pop-Location
    }
  }

  Write-Log "codigo em $remote"
} catch {
  Write-Log $_.Exception.Message
  $failed = $true
} finally {
  if ($stopped) {
    schtasks /Run /TN PlanejaWorker | Out-Null
    Write-Log "PlanejaWorker iniciado"
  }
  Remove-Item $lock -Force -ErrorAction SilentlyContinue
}

if ($failed) { exit 1 }
exit 0
