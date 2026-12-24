#pragma once

#include <SFML/Graphics.hpp>
#include <algorithm>
#include <cmath>
#include <random>

// Build a low-resolution backdrop once, then let SFML scale the texture.
inline sf::Image landscape()
{
    using Color = sf::Color;
    sf::Image image(sf::Vector2u{320, 180});
    std::minstd_rand random(33);
    auto pixel = [&](int x, int y, Color color)
    {
        if (x >= 0 && x < 320 && y >= 0 && y < 180)
            image.setPixel({unsigned(x), unsigned(y)}, color);
    };
    auto mix = [](Color a, Color b, float t)
    {
        t = std::clamp(t, 0.f, 1.f);
        return Color(std::lerp(a.r, b.r, t), std::lerp(a.g, b.g, t), std::lerp(a.b, b.b, t));
    };

    for (int y = 0; y < 180; ++y)
        for (int x = 0; x < 320; ++x)
        {
            const float distance = std::hypot(x - 213.f, y - 129.f);
            const float glow = std::max(0.f, 1.f - distance / 105.f);
            const float t = std::min(1.f, y / 135.f);
            auto color = mix(Color(0x110f36ff), Color(0x63359fff), t * t);
            color = mix(color, Color(0xf477a8ff), std::pow(t, 6.f));
            color = mix(color, Color(0xff9d64ff), glow * glow);
            if (distance < 28 && (y < 117 || y % 5 > (y - 117) / 8))
                color = mix(Color(0xfff6acff), Color(0xff8261ff), (y - 101) / 40.f);
            pixel(x, y, color);
        }

    for (int i = 0; i < 250; ++i)
    {
        const int x = random() % 320, y = random() % 110;
        if (std::hypot(x - 213.f, y - 129.f) < 30)
            continue;
        const auto color = mix(Color(0x514392ff), Color(0xffebffff), (random() % 100) / 100.f);
        pixel(x, y, color);
        if (i % 19 == 0)
        {
            for (int j : {-1, 1})
            {
                pixel(x + j, y, color);
                pixel(x, y + j, color);
            }
            pixel(x, y, Color::White);
        }
    }

    // Stagger the ridgelines so the sun sets in the gap between the peaks.
    auto ridge = [&](int base, int amplitude, Color shade, Color light)
    {
        float noise = 0;
        int previous = 180;
        for (int x = 0; x < 320; ++x)
        {
            noise = noise * 0.9f + int(random() % 3) - 1;
            const float height = std::abs(x - 185) / 180.f + .33f * std::sin(x * .06f + base) +
                                 .17f * std::sin(x * .14f + amplitude);
            const int top = int(base - amplitude * height + noise);
            const int rim = top > previous ? 1 + random() % 4 : 0;
            for (int y = top; y < 180; ++y)
                pixel(x, y, y < top + rim ? light : shade);
            previous = top;
        }
    };
    ridge(139, 23, Color(0x904395ff), Color(0xd963a0ff));
    ridge(147, 30, Color(0x542a7dff), Color(0x783c98ff));
    ridge(159, 38, Color(0x2a1c56ff), Color(0x432577ff));
    ridge(165, 26, Color(0x151232ff), Color(0x231649ff));
    return image;
}
