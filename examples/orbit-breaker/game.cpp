#include "game.hpp"
#include <algorithm>
#include <cmath>

namespace orbit
{
Game::Game()
{
    ball_ = servePosition();
    for (std::size_t row = 0; row < brickRows; ++row)
        for (int column = 0; column < 11; ++column)
            bricks_.push_back({{{54.f + column * 78, 70.f + row * 28}, {72, 22}}, row});
}

sf::Vector2f Game::servePosition() const
{
    return {paddle_, paddleY - radius - 4};
}

void Game::pointPaddle(float x)
{
    paddle_ = std::clamp(x, halfPaddle, windowSize.x - halfPaddle);
}

void Game::launch()
{
    if (flying_)
        return;
    if (!lives_ || won())
        *this = Game{};
    ball_ = servePosition();
    velocity_ = {185.f, -385.f};
    flying_ = true;
}

void Game::advance(float seconds, int direction)
{
    constexpr float maxDelta = 0.04f;
    constexpr float paddleSpeed = 590.f;
    const float dt = std::min(seconds, maxDelta);
    pointPaddle(paddle_ + direction * paddleSpeed * dt);

    // Keep fast-moving balls from skipping through thin bricks at low frame rates.
    constexpr int substeps = 4;
    for (int i = 0; i < substeps; ++i)
        step(dt / substeps);
}

void Game::step(float seconds)
{
    if (!flying_)
    {
        ball_ = servePosition();
        return;
    }

    const auto previous = ball_;
    ball_ += velocity_ * seconds;
    if (ball_.x < radius || ball_.x > windowSize.x - radius)
    {
        ball_.x = std::clamp(ball_.x, radius, windowSize.x - radius);
        velocity_.x = -velocity_.x;
    }
    if (ball_.y < radius)
    {
        ball_.y = radius;
        velocity_.y = -velocity_.y;
    }
    if (previous.y + radius <= paddleY && ball_.y + radius >= paddleY &&
        std::abs(ball_.x - paddle_) <= halfPaddle + radius)
    {
        const float angle = (ball_.x - paddle_) / halfPaddle;
        velocity_ = sf::Vector2f{std::sin(angle), -std::cos(angle)} * 430.f;
        ball_.y = paddleY - radius;
    }
    if (ball_.y > windowSize.y + radius)
    {
        --lives_;
        flying_ = false;
        return;
    }
    hitBrick(previous);
}

void Game::hitBrick(sf::Vector2f previous)
{
    const sf::FloatRect box{ball_ - sf::Vector2f{radius, radius}, {2 * radius, 2 * radius}};
    for (auto it = bricks_.begin(); it != bricks_.end(); ++it)
    {
        const auto& bounds = it->bounds;
        if (!bounds.findIntersection(box))
            continue;
        if (previous.y + radius <= bounds.position.y ||
            previous.y - radius >= bounds.position.y + bounds.size.y)
            velocity_.y = -velocity_.y;
        else
            velocity_.x = -velocity_.x;
        ball_ = previous;
        bricks_.erase(it);
        score_ += 10;
        if (won())
            flying_ = false;
        return;
    }
}
} // namespace orbit
