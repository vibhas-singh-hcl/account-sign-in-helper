$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

foreach ($size in @(16, 32, 48, 128)) {
    $canvas = [System.Drawing.Bitmap]::new(512, 512)
    $graphics = [System.Drawing.Graphics]::FromImage($canvas)
    $background = [System.Drawing.Drawing2D.LinearGradientBrush]::new(
        [System.Drawing.Rectangle]::new(8, 8, 496, 496),
        [System.Drawing.ColorTranslator]::FromHtml('#087f8c'),
        [System.Drawing.ColorTranslator]::FromHtml('#4f46e5'),
        45
    )
    $outline = [System.Drawing.Drawing2D.GraphicsPath]::new()
    $outline.AddArc(8, 8, 200, 200, 180, 90)
    $outline.AddArc(304, 8, 200, 200, 270, 90)
    $outline.AddArc(304, 304, 200, 200, 0, 90)
    $outline.AddArc(8, 304, 200, 200, 90, 90)
    $outline.CloseFigure()
    $foreground = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::White)
    $badge = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml('#172b3a'))
    $check = [System.Drawing.Pen]::new([System.Drawing.Color]::White, 28)
    $output = $null
    $resizer = $null
    try {
        $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
        $graphics.Clear([System.Drawing.Color]::Transparent)
        $graphics.FillPath($background, $outline)
        $graphics.FillEllipse($foreground, 148, 88, 132, 132)
        $graphics.FillEllipse($foreground, 88, 244, 256, 200)
        $graphics.FillEllipse($badge, 270, 266, 228, 228)
        $check.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
        $check.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
        $check.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
        $points = [System.Drawing.Point[]]@(
            [System.Drawing.Point]::new(324, 380),
            [System.Drawing.Point]::new(366, 422),
            [System.Drawing.Point]::new(448, 336)
        )
        $graphics.DrawLines($check, $points)
        $output = [System.Drawing.Bitmap]::new($size, $size)
        $resizer = [System.Drawing.Graphics]::FromImage($output)
        $resizer.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $resizer.DrawImage($canvas, 0, 0, $size, $size)
        $output.Save((Join-Path $PSScriptRoot "icon_$size.png"), [System.Drawing.Imaging.ImageFormat]::Png)
    } finally {
        if ($null -ne $resizer) { $resizer.Dispose() }
        if ($null -ne $output) { $output.Dispose() }
        $check.Dispose()
        $badge.Dispose()
        $foreground.Dispose()
        $outline.Dispose()
        $background.Dispose()
        $graphics.Dispose()
        $canvas.Dispose()
    }
}
