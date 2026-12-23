"""Flask extension singletons."""

from flask_bcrypt import Bcrypt
from flask_cors import CORS
from flask_jwt_extended import JWTManager
from flask_mail import Mail

jwt = JWTManager()
bcrypt = Bcrypt()
cors = CORS()
mail = Mail()
