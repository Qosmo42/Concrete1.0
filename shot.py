from turtle import Screen

from constants import SHOT_RADIUS, LINE_WIDTH
from circleshape import CircleShape
import pygame


class Shot(CircleShape):
    def __init__(self, x: float, y: float) -> None:
        super().__init__(x, y, SHOT_RADIUS)

    def draw(self, screen):
        pygame.draw.circle(screen, "white",self.position, SHOT_RADIUS, LINE_WIDTH)
    def update(self, dt):
        self.position += (self.velocity * dt)
