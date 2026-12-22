<?php

namespace App\Services;

use BaconQrCode\Renderer\Image\ImagickImageBackEnd;
use BaconQrCode\Renderer\Image\SvgImageBackEnd;
use BaconQrCode\Renderer\ImageRenderer;
use BaconQrCode\Renderer\RendererStyle\RendererStyle;
use BaconQrCode\Writer;

class QrisSimulator
{
    public static function generate(string $kodeQr): string
    {
        $imagick = extension_loaded('imagick');
        $backend = $imagick ? new ImagickImageBackEnd('png') : new SvgImageBackEnd();
        $writer = new Writer(new ImageRenderer(new RendererStyle(280), $backend));
        $mime = $imagick ? 'image/png' : 'image/svg+xml';

        return "data:{$mime};base64,".base64_encode($writer->writeString($kodeQr));
    }
}
