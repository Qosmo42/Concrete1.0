#pragma once

#include "game.hpp"
#include <SFML/Graphics.hpp>
#include <array>

namespace orbit
{
// Batch bricks and paddle into one triangle mesh.
inline void block(sf::VertexArray& mesh, sf::FloatRect rect, sf::Color color)
{
    const auto a = rect.position;
    const auto b = a + rect.size;
    for (auto point : {a, sf::Vector2f{b.x, a.y}, b, b, sf::Vector2f{a.x, b.y}, a})
        mesh.append({point, color});
}

inline void draw(sf::RenderTarget& target, const Game& game)
{
    constexpr std::array colors{0xff668bffu, 0xffab59ffu, 0xffe071ffu, 0x53e6c6ffu, 0x7d9affffu};
    static_assert(colors.size() == brickRows);
    sf::VertexArray mesh(sf::PrimitiveType::Triangles);
    for (const auto& [bounds, row] : game.bricks())
    {
        const auto [x, y] = bounds.position;
        const auto [width, height] = bounds.size;
        block(mesh, {{x, y + 3}, {width, height - 1}}, sf::Color(0x110b32ff));
        block(mesh, bounds, sf::Color(colors[row]));
        block(mesh, {{x, y}, {width, 3}}, sf::Color(255, 255, 255, 114));
        block(mesh, {{x, y + height - 4}, {width, 4}}, sf::Color(43, 9, 71, 72));
    }
    const float left = game.paddle() - halfPaddle;
    constexpr float width = 2 * halfPaddle;
    block(mesh, {{left, paddleY}, {width, 16}}, sf::Color(0xece9ffff));
    for (float end : {left, left + width - 18})
        block(mesh, {{end, paddleY}, {18, 16}}, sf::Color(0xb58affff));
    block(mesh, {{left, paddleY + 12}, {width, 4}}, sf::Color(0x8866eaff));
    target.draw(mesh);

    sf::CircleShape orb(radius);
    orb.setOrigin({radius, radius});
    orb.setPosition(game.ball());
    target.draw(orb);
}
} // namespace orbit
