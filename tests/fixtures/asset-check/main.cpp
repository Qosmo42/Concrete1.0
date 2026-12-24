#include <SFML/Graphics.hpp>
#include <fstream>

int main()
{
    int red, green, blue;
    if (!(std::ifstream("assets/color.txt") >> red >> green >> blue))
        return 1;

    const sf::Color loaded(red, green, blue);
    sf::RenderWindow window(sf::VideoMode({640, 480}), "Asset check");
    bool pressed = false;
    while (window.isOpen())
    {
        while (const auto event = window.pollEvent())
        {
            if (event->is<sf::Event::Closed>())
                return 0;
            if (const auto* key = event->getIf<sf::Event::KeyPressed>())
                pressed = key->code == sf::Keyboard::Key::Down;
        }
        window.clear(pressed ? loaded : sf::Color::Black);
        window.display();
    }
}
