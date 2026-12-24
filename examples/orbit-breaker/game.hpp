#pragma once

#include <SFML/Graphics/Rect.hpp>
#include <SFML/System/Vector2.hpp>
#include <cstddef>
#include <vector>

namespace orbit
{
inline constexpr sf::Vector2u windowSize{960, 540};
inline constexpr float paddleY = 490.f;
inline constexpr float halfPaddle = 66.f;
inline constexpr float radius = 8.f;
inline constexpr std::size_t brickRows = 5;

struct Brick
{
    sf::FloatRect bounds;
    std::size_t row;
};

class Game
{
public:
    Game();

    void pointPaddle(float x);
    void launch();
    void advance(float seconds, int direction);

    const std::vector<Brick>& bricks() const { return bricks_; }
    float paddle() const { return paddle_; }
    sf::Vector2f ball() const { return ball_; }
    int lives() const { return lives_; }
    int score() const { return score_; }
    bool flying() const { return flying_; }
    bool won() const { return bricks_.empty(); }

private:
    sf::Vector2f servePosition() const;
    void step(float seconds);
    void hitBrick(sf::Vector2f previous);

    std::vector<Brick> bricks_;
    float paddle_ = windowSize.x / 2.f;
    sf::Vector2f ball_;
    sf::Vector2f velocity_;
    int lives_ = 3;
    int score_ = 0;
    bool flying_ = false;
};
} // namespace orbit
