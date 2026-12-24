<?php

use App\Support\GoogleDriveVideoLink;

it('only accepts supported HTTPS Google Drive file links', function (string $url, bool $valid): void {
    expect(GoogleDriveVideoLink::valid($url))->toBe($valid);
})->with([
    ['https://drive.google.com/file/d/ABCdef_123456/view', true],
    ['https://drive.google.com/file/d/ABCdef_123456/view?usp=sharing', true],
    ['https://drive.google.com/open?id=ABCdef_123456', true],
    ['http://drive.google.com/file/d/ABCdef_123456/view', false],
    ['https://drive.google.com.evil.test/file/d/ABCdef_123456/view', false],
    ['https://evil.test@drive.google.com/file/d/ABCdef_123456/view', false],
    ['https://drive.google.com/file/d/ABCdef_123456/view?x=1', false],
    ['https://drive.google.com/file/d/short/view', false],
]);
