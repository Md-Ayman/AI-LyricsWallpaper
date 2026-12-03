[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]
function Await($op, $type) {
  $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
  $t.Wait(-1) | Out-Null
  $t.Result
}
$mgrType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$propType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime]
$mgr = Await ($mgrType::RequestAsync()) $mgrType

while ($true) {
  $json = '{"none":true}'
  try {
    $s = $null
    foreach ($x in $mgr.GetSessions()) { if ($x.SourceAppUserModelId -like '*spotify*') { $s = $x } }
    if (-not $s) { $s = $mgr.GetCurrentSession() }
    if ($s) {
      $p = Await ($s.TryGetMediaPropertiesAsync()) $propType
      $tl = $s.GetTimelineProperties()
      $pb = $s.GetPlaybackInfo()
      $json = @{
        title   = $p.Title
        artist  = $p.Artist
        album   = $p.AlbumTitle
        pos     = $tl.Position.TotalSeconds
        end     = $tl.EndTime.TotalSeconds
        playing = ($pb.PlaybackStatus -eq 4)
        lu      = $tl.LastUpdatedTime.ToUnixTimeMilliseconds()
        ts      = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
      } | ConvertTo-Json -Compress
    }
  } catch { }
  try {
    [Console]::Out.WriteLine($json)
    [Console]::Out.Flush()
  } catch { exit }   # the app has closed
  Start-Sleep -Milliseconds 400
}
