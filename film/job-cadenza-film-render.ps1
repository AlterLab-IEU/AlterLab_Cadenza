. 'C:\Users\Pc\AlterLab\setup\lib.ps1'
Set-Log 'cadenza-film-render'
$film = 'C:\Users\Pc\Desktop\Cem_Ipek\RnD\Cadenza\film'
$stage = 'codes,sound,sheet'
if (Test-Path "$film\stage.txt") { $stage = (Get-Content "$film\stage.txt" -Raw).Trim() }
L "stages: $stage"
$st = $stage.Split(',')
Set-Location $film
if ($st -contains 'codes') { Run 'song clock codes' { & python -X utf8 render.py codes play_full play_dd 2>&1 } }
if ($st -contains 'sound') { Run 'soundtrack' { & python -X utf8 sound.py 2>&1 } }
if ($st -contains 'sheet') { Run 'shot sheet' { & python -X utf8 render.py sheet 2>&1; & python -X utf8 render.py preview 8.5 16.6 21.0 33.0 45.0 49.2 57.0 66.5 69.5 72.6 2>&1 } }
if ($st -contains 'inspect') { Run 'inspect takes' { & python -X utf8 takes_look.py games 2>&1 } }
if ($st -contains 'frames') {
  Run 'frames' { Remove-Item "$film\out\frames" -Recurse -Force -ErrorAction SilentlyContinue; & python -X utf8 render.py frames 2>&1 | Select-Object -Last 3; (Get-ChildItem "$film\out\frames" -Filter *.jpg).Count }
}
if ($st -contains 'encode') {
  Run 'encode' {
    & ffmpeg -hide_banner -v error -y -framerate 30 -i "$film\out\frames\%05d.jpg" -i "$film\out\soundtrack.wav" `
      -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" -c:v libx264 -preset slow -crf 16 -profile:v high -level 4.2 `
      -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac -b:a 256k -ar 48000 -movflags +faststart -shortest "$film\out\Cadenza_promo_90s.mp4" 2>&1
    & ffprobe -v error -show_entries format=duration:stream=codec_name,width,height,r_frame_rate -of compact "$film\out\Cadenza_promo_90s.mp4" 2>&1
  }
}
if ($st -contains 'verify') { Run 'verify cuts' { & python -X utf8 verify.py "$film\out\Cadenza_promo_90s.mp4" 2>&1 } }
Done
