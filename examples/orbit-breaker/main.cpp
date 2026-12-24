#include "game.hpp"
#include "landscape.hpp"
#include "render.hpp"
#include <SFML/Graphics.hpp>

namespace
{
// Each WebAssembly instance has its own game, shared by main and the C exports.
orbit::Game game;
using Key = sf::Keyboard::Key;

void handleInput(const sf::Event& event)
{
    if (const auto* key = event.getIf<sf::Event::KeyPressed>(); key && key->code == Key::Space)
        game.launch();
    if (const auto* move = event.getIf<sf::Event::MouseMoved>())
        game.pointPaddle(static_cast<float>(move->position.x));
    if (const auto* touch = event.getIf<sf::Event::TouchMoved>())
        game.pointPaddle(static_cast<float>(touch->position.x));
    if (event.is<sf::Event::MouseButtonPressed>() || event.is<sf::Event::TouchBegan>())
        game.launch();
}
} // namespace

#ifdef __EMSCRIPTEN__
#include <emscripten.h>
extern "C"
{
EMSCRIPTEN_KEEPALIVE int gameScore() { return game.score(); }
EMSCRIPTEN_KEEPALIVE int gameLives() { return game.lives(); }
EMSCRIPTEN_KEEPALIVE int gameWon() { return game.won(); }
EMSCRIPTEN_KEEPALIVE int gameFlying() { return game.flying(); }
EMSCRIPTEN_KEEPALIVE void launch() { game.launch(); }
}
#endif

int main()
{
    sf::RenderWindow window(sf::VideoMode(orbit::windowSize), "Orbit Breaker");
    window.setKeyRepeatEnabled(false);
    const sf::Texture texture(landscape());
    sf::Sprite background(texture);
    background.setScale({3, 3});
    sf::Clock clock;

    while (window.isOpen())
    {
        const float dt = clock.restart().asSeconds();
        while (const auto event = window.pollEvent())
        {
            if (event->is<sf::Event::Closed>())
                return 0;
            handleInput(*event);
        }
        const int direction = int(sf::Keyboard::isKeyPressed(Key::Right)) -
                              int(sf::Keyboard::isKeyPressed(Key::Left));
        game.advance(dt, direction);
        window.clear();
        window.draw(background);
        orbit::draw(window, game);
        window.display();
    }
}
