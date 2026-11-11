# Speaks every segment of a tutorial script to its own WAV and writes their durations.
#   powershell -File tts.ps1 -Script pilot-script.json -OutDir <dir>
param([Parameter(Mandatory)][string]$Script, [Parameter(Mandatory)][string]$OutDir)
Add-Type -AssemblyName System.Speech
$spec = Get-Content -Raw -Encoding UTF8 $Script | ConvertFrom-Json
New-Item -ItemType Directory -Force $OutDir | Out-Null
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$synth.SelectVoice($spec.voice)
$synth.Rate = [int]$spec.rate
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(48000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$durations = [ordered]@{}
foreach ($seg in $spec.segments) {
  $wav = Join-Path $OutDir ($seg.id + '.wav')
  $synth.SetOutputToWaveFile($wav, $fmt)
  $synth.Speak($seg.text)
  $synth.SetOutputToNull()
  $bytes = (Get-Item $wav).Length - 44          # 44-byte RIFF header, 16-bit mono 48 kHz
  $durations[$seg.id] = [math]::Round($bytes / (48000 * 2), 3)
}
$synth.Dispose()
$json = $durations | ConvertTo-Json
[System.IO.File]::WriteAllText((Join-Path $OutDir 'durations.json'), $json, (New-Object System.Text.UTF8Encoding($false)))
$json
