. 'C:\Users\Pc\AlterLab\setup\lib.ps1'
Set-Log 'cadenza-capture4'
$app = 'C:\Users\Pc\Desktop\Cem_Ipek\RnD\Cadenza'
$film = "$app\film"
$qa = 'C:\Users\Pc\Desktop\Cem_Ipek\RnD\CadenzaQA'
$pw = 'file:///C:/Users/Pc/Desktop/Cem_Ipek/RnD/Podium/experiments/v59-polish/node_modules/playwright-core/index.mjs'
$chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
$blender = 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe'
$env:NODE_ENV = $null
Run 'typecheck' { Set-Location $app; & pnpm exec tsc --noEmit -p . 2>&1 | Select-Object -Last 6; "tsc exit $LASTEXITCODE" }
Run 'tests' { Set-Location $app; & pnpm exec vitest run 2>&1 | Select-String -Pattern 'Test Files|Tests |FAIL|failed' }
Run 'build' { Set-Location $app; & pnpm exec vite build 2>&1 | Select-Object -Last 2 }
$global:srv = $null
Run 'server' { $global:srv = Start-Process node -ArgumentList "`"$qa\serve.mjs`"", "`"$app\dist`"", '5267' -WindowStyle Hidden -PassThru; Start-Sleep -Seconds 2; $r = Invoke-WebRequest 'http://127.0.0.1:5267/' -UseBasicParsing -TimeoutSec 5; "http $($r.StatusCode)" }
Run 'capture' { Set-Location $app; & node film\capture.mjs 'http://127.0.0.1:5267/' $film $pw $chrome 'songs,play_dd,play_full,lessons,games,session,home' 2>&1 | Select-Object -Last 16 }
Run 'stop server' { Stop-Process -Id $global:srv.Id -ErrorAction SilentlyContinue; "stopped" }
Run 'song clock codes' { Set-Location $film; & python -X utf8 render.py codes play_full 2>&1; & python -X utf8 render.py codes play_dd 2>&1 }
Run 'piano render' { Set-Location $film; & python -X utf8 piano_render.py data\rach-film.json audio\rach-film.wav 2>&1 | Select-Object -Last 6 }
Run 'soundtrack' { Set-Location $film; & python -X utf8 launch_sound.py 2>&1 | Select-Object -Last 6 }
Run 'old hero frames aside' { Set-Location $film; if ((Test-Path hero\out) -and -not (Test-Path hero\out_opening-night)) { Rename-Item hero\out 'out_opening-night' }; "hero\out: " + (Test-Path hero\out) }
Run 'prep' { Set-Location $film; & python -X utf8 launch.py prep 2>&1 | Select-Object -Last 3 }
Run 'hero test stills' { Set-Location $film; & $blender -b --factory-startup --python "$film\hero\scene.py" -- --test --samples 96 2>&1 | Select-String -Pattern 'scene built|test |Error|error|Traceback' }
Run 'shot sheet' { Set-Location $film; & python -X utf8 launch.py sheet 2>&1 | Select-Object -Last 3 }
Done
