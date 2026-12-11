. 'C:\Users\Pc\AlterLab\setup\lib.ps1'
Set-Log 'cadenza-lanes'
$app = 'C:\Users\Pc\Desktop\Cem_Ipek\RnD\Cadenza'
$qa = 'C:\Users\Pc\Desktop\Cem_Ipek\RnD\CadenzaQA'
$pw = 'file:///C:/Users/Pc/Desktop/Cem_Ipek/RnD/Podium/experiments/v59-polish/node_modules/playwright-core/index.mjs'
$chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
$env:NODE_ENV = $null
Run 'typecheck' { Set-Location $app; & pnpm exec tsc --noEmit 2>&1; "tsc exit $LASTEXITCODE" }
Run 'tests' { Set-Location $app; & pnpm exec vitest run 2>&1 | Select-String -Pattern 'Test Files|Tests |FAIL|failed' }
Run 'build' { Set-Location $app; & pnpm exec vite build 2>&1 | Select-Object -Last 2 }
$global:srv = $null
Run 'server' { $global:srv = Start-Process node -ArgumentList "`"$qa\serve.mjs`"", "`"$app\dist`"", '5266' -WindowStyle Hidden -PassThru; Start-Sleep -Seconds 2; $r = Invoke-WebRequest 'http://127.0.0.1:5266/' -UseBasicParsing -TimeoutSec 5; "http $($r.StatusCode)" }
Run 'flicker probe' { Set-Location $qa; & node flicker.mjs 'http://127.0.0.1:5266/' 'lanes' "$qa\out" $pw 2>&1 | Select-String -Pattern '"errors"|"fps"|longestFrameMs|globalLumaStepMax' }
Run 'capture play_full' { Set-Location $app; & node film\capture.mjs 'http://127.0.0.1:5266/' "$app\film" $pw $chrome 'play_full' 2>&1 | Select-Object -Last 8 }
Run 'stop server' { Stop-Process -Id $global:srv.Id -ErrorAction SilentlyContinue; "stopped" }
Run 'song clock codes' { Set-Location "$app\film"; & python -X utf8 render.py codes play_full 2>&1 }
Done
