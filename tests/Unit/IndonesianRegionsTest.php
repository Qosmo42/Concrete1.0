<?php

use App\Support\IndonesianRegions;

it('contains the full regional hierarchy with valid province relationships', function (): void {
    $regions = new IndonesianRegions;
    $provinces = $regions->provinces();
    expect($provinces)->toHaveCount(38);
    $count = 0;
    foreach ($provinces as $code => $name) {
        $cities = $regions->regencies((string) $code);
        expect($name)->not->toBeEmpty()->and($cities)->not->toBeEmpty();
        foreach ($cities as $cityCode => $cityName) {
            expect($cityName)->not->toBeEmpty()
                ->and(str_starts_with((string) $cityCode, (string) $code))->toBeTrue();
            $count++;
        }
    }
    expect($count)->toBe(514)
        ->and($regions->contains('34', '3471'))->toBeTrue()
        ->and($regions->contains('33', '3471'))->toBeFalse()
        ->and($regions->contains('99', '9901'))->toBeFalse();
});
