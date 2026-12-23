# Run manually when the source artwork changes. Builds use the generated files directly.
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$icons = @(16,20,24,28,32,36,40,44,48,56,60,64,72,80,96,128,256)

function New-PrismaticFrame([Drawing.Image]$Image, [int]$Size) {
  $bitmap=[Drawing.Bitmap]::new($Size,$Size,[Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $canvas=[Drawing.Graphics]::FromImage($bitmap)
  $png=[IO.MemoryStream]::new()
  try {
    $canvas.CompositingMode='SourceCopy'
    $canvas.InterpolationMode='HighQualityBicubic'
    $canvas.PixelOffsetMode='HighQuality'
    $canvas.Clear([Drawing.Color]::Transparent)
    # Optical alignment measured on the 1254 px master. Scale offsets with the source.
    $x=[int][Math]::Round(6*$Image.Width/1254)
    $y=[int][Math]::Round(64*$Image.Height/1254)
    $box=[Drawing.Rectangle]::new(0,0,$Size,$Size)
    $canvas.DrawImage($Image,$box,$x,$y,$Image.Width,$Image.Height,[Drawing.GraphicsUnit]::Pixel)
    $bitmap.Save($png,[Drawing.Imaging.ImageFormat]::Png)
    return ,$png.ToArray()
  } finally {
    $canvas.Dispose()
    $bitmap.Dispose()
    $png.Dispose()
  }
}

$source=[Drawing.Bitmap]::FromFile((Join-Path $PSScriptRoot 'Prismatic-ice.png'))
$out=[IO.MemoryStream]::new()
$writer=[IO.BinaryWriter]::new($out)
try {
  if($source.Width -ne $source.Height -or $source.Width -lt 256){throw 'Expected a square master icon of at least 256px.'}
  $writer.Write([uint16]0)
  $writer.Write([uint16]1)
  $writer.Write([uint16]$icons.Length)
  $pos=6+16*$icons.Length
  $chunks=[Collections.Generic.List[byte[]]]::new()
  foreach($size in $icons) {
    $chunk=New-PrismaticFrame $source $size
    # ICONDIR uses zero for the width and height of a 256px frame.
    $writer.Write([byte]($size%256))
    $writer.Write([byte]($size%256))
    $writer.Write([uint16]0)
    $writer.Write([uint16]1)
    $writer.Write([uint16]32)
    $writer.Write([uint32]$chunk.Length)
    $writer.Write([uint32]$pos)
    $pos+=$chunk.Length
    $chunks.Add($chunk)
  }
  foreach ($chunk in $chunks) { $writer.Write($chunk) }
  $panel=New-PrismaticFrame $source (3*19)
  [IO.File]::WriteAllBytes((Join-Path $PSScriptRoot '..\client\ice.png'),$panel)
  [IO.File]::WriteAllBytes((Join-Path $PSScriptRoot '..\launcher\Prismatic.ico'),$out.ToArray())
} finally {
  $writer.Dispose()
  $out.Dispose()
  $source.Dispose()
}
