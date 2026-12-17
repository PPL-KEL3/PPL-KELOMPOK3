$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "=== TPR-11: Verifikasi Penyedia (19 TC) ===" -ForegroundColor Cyan
& .\.venv\Scripts\python.exe -m pytest test_tpr11_provider_verification.py -v
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "`n=== TPR-12: Jadwal & Ketersediaan (13 TC) ===" -ForegroundColor Cyan
& .\.venv\Scripts\python.exe -m pytest test_tpr12_schedule_availability.py -v
exit $LASTEXITCODE
