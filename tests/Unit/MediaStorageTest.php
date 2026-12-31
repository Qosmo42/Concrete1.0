<?php

namespace Tests\Unit;

use App\Support\MediaStorage;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class MediaStorageTest extends TestCase
{
    public function test_returns_cloudinary_cdn_url_when_media_disk_is_cloudinary(): void
    {
        config([
            'filesystems.media_disk' => 'cloudinary',
            'filesystems.disks.cloudinary.cloud_name' => 'dvs5z213v',
            'filesystems.disks.cloudinary.folder' => 'bee2bix',
        ]);

        $this->assertTrue(MediaStorage::isCloudinary());
        $this->assertSame(
            'https://res.cloudinary.com/dvs5z213v/image/upload/f_auto,q_auto/bee2bix/brand-logos/munchee',
            MediaStorage::url('brand-logos/munchee.webp')
        );
        $this->assertSame(
            'https://res.cloudinary.com/dvs5z213v/image/upload/bee2bix/shop-logos/logo.svg',
            MediaStorage::url('shop-logos/logo.svg')
        );
        $this->assertSame(
            'https://res.cloudinary.com/dvs5z213v/image/upload/f_jpg,q_85,w_400,c_limit/bee2bix/distributor-logos/gocart',
            MediaStorage::url('distributor-logos/gocart.png', 'f_jpg,q_85,w_400,c_limit')
        );
    }

    public function test_returns_local_public_url_when_media_disk_is_public(): void
    {
        Storage::fake('public');
        config(['filesystems.media_disk' => 'public']);

        $this->assertFalse(MediaStorage::isCloudinary());
        $this->assertNull(MediaStorage::url('brand-logos/missing.png'));

        Storage::disk('public')->put('brand-logos/sample.png', 'fake-image');
        $url = MediaStorage::url('brand-logos/sample.png');

        $this->assertNotNull($url);
        $this->assertStringContainsString('brand-logos/sample.png', $url);
    }

    public function test_passes_through_absolute_urls_unchanged(): void
    {
        $url = 'https://res.cloudinary.com/dvs5z213v/image/upload/bee2bix/test.jpg';
        $this->assertSame($url, MediaStorage::url($url));
        $this->assertNull(MediaStorage::url(null));
        $this->assertNull(MediaStorage::url(''));
    }
}
