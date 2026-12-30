$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "Starting MatterMind Backend (port 8000)..." -ForegroundColor Cyan
$BackendProc = Start-Process -FilePath "$Root\backend\.venv\Scripts\python.exe" `
  -ArgumentList "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000" `
  -WorkingDirectory "$Root\backend" `
  -PassThru

Write-Host "Starting MatterMind Frontend (port 5173)..." -ForegroundColor Cyan
$FrontendProc = Start-Process -FilePath "npm.cmd" `
  -ArgumentList "run", "dev", "--", "--host", "127.0.0.1", "--port", "5173" `
  -WorkingDirectory "$Root\frontend" `
  -PassThru

Write-Host "MatterMind is launching at http://127.0.0.1:5173 (API: http://127.0.0.1:8000/docs)" -ForegroundColor Green
Write-Host "Press Ctrl+C to stop."

try {
  Wait-Process -Id $BackendProc.Id, $FrontendProc.Id
} finally {
  if (!$BackendProc.HasExited) { Stop-Process -Id $BackendProc.Id -Force }
  if (!$FrontendProc.HasExited) { Stop-Process -Id $FrontendProc.Id -Force }
}
