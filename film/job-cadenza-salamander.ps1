. 'C:\Users\Pc\AlterLab\setup\lib.ps1'
Set-Log 'cadenza-salamander'
$app = 'C:\Users\Pc\Desktop\Cem_Ipek\RnD\Cadenza'
$qa = 'C:\Users\Pc\Desktop\Cem_Ipek\RnD\CadenzaQA'
$sal = "$app\art-src\SalamanderGrandPiano"
$pw = 'file:///C:/Users/Pc/Desktop/Cem_Ipek/RnD/Podium/experiments/v59-polish/node_modules/playwright-core/index.mjs'
$chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
$env:NODE_ENV = $null
Run 'clone Salamander' {
  if (-not (Test-Path "$sal\Samples")) { & git clone --depth 1 https://github.com/sfzinstruments/SalamanderGrandPiano "$sal" 2>&1 | Select-Object -Last 3 }
  "flac files: " + (Get-ChildItem "$sal\Samples" -Filter *.flac).Count
  & git -C "$sal" log -1 --format='%h %ad %s' 2>&1
}
Run 'app piano (light cut)' { Set-Location $app; & python -X utf8 scripts\build-piano.py "$sal" 2>&1 }
Run 'film piano (full library)' { Set-Location "$app\film"; & python -X utf8 piano_render.py data\opening-night.json audio\opening-night-salamander.wav 2>&1 }
Run 'typecheck' { Set-Location $app; & pnpm exec tsc --noEmit 2>&1; "tsc exit $LASTEXITCODE" }
Run 'tests' { Set-Location $app; & pnpm exec vitest run 2>&1 | Select-String -Pattern 'Test Files|Tests |FAIL|failed' }
Run 'build' { Set-Location $app; & pnpm exec vite build 2>&1 | Select-Object -Last 2 }
$global:srv = $null
Run 'server' { $global:srv = Start-Process node -ArgumentList "`"$qa\serve.mjs`"", "`"$app\dist`"", '5265' -WindowStyle Hidden -PassThru; Start-Sleep -Seconds 2; $r = Invoke-WebRequest 'http://127.0.0.1:5265/' -UseBasicParsing -TimeoutSec 5; "http $($r.StatusCode)" }
Run 'audio probe (Salamander)' { Set-Location $qa; & node probe-audio.mjs 'http://127.0.0.1:5265/' "$qa\out\probe-audio-salamander.json" $pw $chrome 2>&1 | Select-Object -Last 6 }
Run 'capture play_full,songs' { Set-Location $app; & node film\capture.mjs 'http://127.0.0.1:5265/' "$app\film" $pw $chrome 'play_full,songs' 2>&1 | Select-Object -Last 12 }
Run 'stop server' { Stop-Process -Id $global:srv.Id -ErrorAction SilentlyContinue; "stopped" }
Run 'song clock codes' { Set-Location "$app\film"; & python -X utf8 render.py codes play_full 2>&1 }
Done
