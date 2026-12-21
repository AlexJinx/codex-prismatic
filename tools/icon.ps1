$ErrorActionPreference="Stop"
Add-Type -AssemblyName System.Drawing
$icons = @(16,24,32,48,64,128,256)
$out = [IO.MemoryStream]::new()
$writer = [IO.BinaryWriter]::new($out)
$writer.Write([uint16]0)
$writer.Write([uint16]1)
$writer.Write([uint16]$icons.Length)
$pos = 6 + $icons.Length*16
$chunks = [Collections.Generic.List[byte[]]]::new()
foreach ($size in $icons) {
  $bmp = [Drawing.Bitmap]::new($size,$size)
  $g=[Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode='AntiAlias'
  $g.ScaleTransform(($size/100.0),($size/100.0))
  $g.Clear([Drawing.Color]::Transparent)
  $brush=[Drawing.Drawing2D.LinearGradientBrush]::new([Drawing.Point]::new(6,45),[Drawing.Point]::new(94,57),[Drawing.ColorTranslator]::FromHtml('#158EDB'),[Drawing.ColorTranslator]::FromHtml('#8A50DB'))
  $blend=[Drawing.Drawing2D.ColorBlend]::new(3)
  $blend.Colors=[Drawing.Color[]]@([Drawing.ColorTranslator]::FromHtml('#158EDB'),[Drawing.ColorTranslator]::FromHtml('#375DDE'),[Drawing.ColorTranslator]::FromHtml('#8A50DB'))
  $blend.Positions=[single[]]@(0,0.52,1)
  $brush.InterpolationColors=$blend
  function Face([int[]]$points) {
    $poly=[Drawing.Point[]]@(for($i=0;$i -lt $points.Count;$i+=2){[Drawing.Point]::new($points[$i],$points[($i+1)])})
    $g.FillPolygon($brush,$poly)
  }
  Face @(4,88,42,12,58,12,96,88,75,88,50,33,25,88)
  Face @(37,75,46,58,67,58,75,75)
  $brush.Dispose()
  $m=[IO.MemoryStream]::new()
  $bmp.Save($m,[Drawing.Imaging.ImageFormat]::Png)
  $chunk=$m.ToArray()
  $writer.Write([byte]($size%256));$writer.Write([byte]($size%256))
  $writer.Write([uint16]0);$writer.Write([uint16]1);$writer.Write([uint16]32)
  $writer.Write([uint32]$chunk.Length);$writer.Write([uint32]$pos)
  $pos+=$chunk.Length
  $chunks.Add($chunk)
  $g.Dispose();$m.Dispose();$bmp.Dispose()
}
foreach ($chunk in $chunks) {$writer.Write($chunk)}
[IO.File]::WriteAllBytes((Join-Path $PSScriptRoot '..\launcher\Auren.ico'),$out.ToArray())
$writer.Dispose();$out.Dispose()
