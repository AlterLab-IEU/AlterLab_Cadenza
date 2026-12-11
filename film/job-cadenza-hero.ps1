. 'C:\Users\Pc\AlterLab\setup\lib.ps1'
Set-Log 'cadenza-hero'
$film = 'C:\Users\Pc\Desktop\Cem_Ipek\RnD\Cadenza\film'
$blender = 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe'
$stage = 'prep,sound,test'
if (Test-Path "$film\hero\stage.txt") { $stage = (Get-Content "$film\hero\stage.txt" -Raw).Trim() }
$bargs = ''
if (Test-Path "$film\hero\args.txt") { $bargs = (Get-Content "$film\hero\args.txt" -Raw).Trim() }
L "stages: $stage  blender args: $bargs"
$st = $stage.Split(',')
Set-Location $film
if ($st -contains 'prep') { Run 'hero screens and display' { & python -X utf8 launch.py prep 2>&1 } }
if ($st -contains 'sound') { Run 'launch soundtrack' { & python -X utf8 launch_sound.py 2>&1 } }
if ($st -contains 'test') { Run 'hero test stills' { & $blender -b --factory-startup --python "$film\hero\scene.py" -- --test $bargs.Split(' ') 2>&1 | Select-String -Pattern 'scene built|test |Error|error|Traceback|line ' } }
if ($st -contains 'render') { Run 'hero render' { & $blender -b --factory-startup --python "$film\hero\scene.py" -- $bargs.Split(' ') 2>&1 | Select-String -Pattern 'scene built|rendered|Error|error|Traceback|line ' } }
if ($st -contains 'sheet') { Run 'launch shot sheet' { & python -X utf8 launch.py sheet 2>&1 } }
if ($st -contains 'frames') { Run 'launch frames' { Remove-Item "$film\out\launch_frames" -Recurse -Force -ErrorAction SilentlyContinue; & python -X utf8 launch.py frames 2>&1 | Select-Object -Last 3; (Get-ChildItem "$film\out\launch_frames" -Filter *.jpg).Count } }
if ($st -contains 'encode') {
  Run 'encode' {
    & ffmpeg -hide_banner -v error -y -framerate 30 -i "$film\out\launch_frames\%05d.jpg" -i "$film\out\launch_soundtrack.wav" `
      -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" -c:v libx264 -preset slow -crf 15 -profile:v high -level 4.2 `
      -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac -b:a 320k -ar 48000 -movflags +faststart -shortest "$film\out\Cadenza_launch_90s.mp4" 2>&1
    & ffprobe -v error -show_entries format=duration:stream=codec_name,width,height,r_frame_rate -of compact "$film\out\Cadenza_launch_90s.mp4" 2>&1
  }
}
if ($st -contains 'verify') { Run 'verify cuts' { $env:CUT = 'launch'; & python -X utf8 verify.py "$film\out\Cadenza_launch_90s.mp4" 2>&1 } }
Done
