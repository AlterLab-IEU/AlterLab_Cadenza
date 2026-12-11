. 'C:\Users\Pc\AlterLab\setup\lib.ps1'
Set-Log 'cadenza-film-capture'
$app = 'C:\Users\Pc\Desktop\Cem_Ipek\RnD\Cadenza'
$qa = 'C:\Users\Pc\Desktop\Cem_Ipek\RnD\CadenzaQA'
$pw = 'file:///C:/Users/Pc/Desktop/Cem_Ipek/RnD/Podium/experiments/v59-polish/node_modules/playwright-core/index.mjs'
$chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
$takes = $env:CADENZA_TAKES
if (-not $takes) { $takes = 'audio,home,songs,play_dd,play_full,lessons,games,session' }
if (Test-Path "$app\film\takes.txt") { $takes = (Get-Content "$app\film\takes.txt" -Raw).Trim() }
Run 'typecheck' { Set-Location $app; & pnpm exec tsc --noEmit 2>&1; "tsc exit $LASTEXITCODE" }
Run 'tests' { Set-Location $app; & pnpm exec vitest run 2>&1 | Select-String -Pattern 'Test Files|Tests |FAIL|failed' }
Run 'build' { Set-Location $app; & pnpm exec vite build 2>&1 | Select-Object -Last 2 }
$global:srv = $null
Run 'server' { $global:srv = Start-Process node -ArgumentList "`"$qa\serve.mjs`"", "`"$app\dist`"", '5265' -WindowStyle Hidden -PassThru; Start-Sleep -Seconds 2; $r = Invoke-WebRequest 'http://127.0.0.1:5265/' -UseBasicParsing -TimeoutSec 5; "http $($r.StatusCode)" }
Run "capture $takes" { Set-Location $app; & node film\capture.mjs 'http://127.0.0.1:5265/' "$app\film" $pw $chrome $takes 2>&1 }
Run 'stop server' { Stop-Process -Id $global:srv.Id -ErrorAction SilentlyContinue; "stopped" }
Done
