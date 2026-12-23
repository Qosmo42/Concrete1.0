import sys
import requests
from PyQt5.QtWidgets import QApplication, QWidget, QLabel, QPushButton, QLineEdit, QVBoxLayout
from PyQt5.QtCore import Qt

class WeatherApp(QWidget):
    def __init__(self):
        super().__init__()
        # self.setGeometry(500, 210, 900, 600)
        self.city_label = QLabel("Enter city name", self)
        self.city_input = QLineEdit(self)
        self.get_weather = QPushButton("Get Weather", self)
        self.temperature_label = QLabel(self)
        self.emoji_label = QLabel(self)
        self.description_label = QLabel(self)

        self.InitUI()

    def InitUI(self):
        self.setWindowTitle("Weather App")
        vbox = QVBoxLayout()

        vbox.addWidget(self.city_label)
        vbox.addWidget(self.city_input)
        vbox.addWidget(self.get_weather)
        vbox.addWidget(self.temperature_label)
        vbox.addWidget(self.emoji_label)
        vbox.addWidget(self.description_label)

        self.setLayout(vbox)

        self.city_label.setAlignment(Qt.AlignCenter)
        self.city_input.setAlignment(Qt.AlignCenter)
        self.temperature_label.setAlignment(Qt.AlignCenter)
        self.emoji_label.setAlignment(Qt.AlignCenter)
        self.description_label.setAlignment(Qt.AlignCenter)

        self.city_label.setObjectName("city_label")
        self.city_input.setObjectName("city_input")
        self.temperature_label.setObjectName("temperature_label")
        self.emoji_label.setObjectName("emoji_label")
        self.description_label.setObjectName("description_label")
        self.get_weather.setObjectName("get_weather")

        self.setStyleSheet(""" 
            QLabel, QPushButton{
                font-family: calibri;
            }
            QLabel#city_label{
                font-size: 40px;
                font-style: italic;
            }
            QLineEdit#city_input{
                font-size: 40px;
            }
            QPushButton#get_weather{
                font-size: 30px;
                font-weight: bold;
            }
            QLabel#temperature_label{
                font-size: 65px;
            }
            QLabel#emoji_label{
                font-size: 120px;
                font-family: Segoe UI emoji;
            }
            QLabel#description_label{
                font-size: 60px;
            }
        """)

        self.get_weather.clicked.connect(self.get_the_weather)

    def get_the_weather(self):
        API_KEY = "f2baf8d4cefc32d5a85c8703d602011a"
        city = self.city_input.text()
        URL = f"https://api.openweathermap.org/data/2.5/weather?q={city}&appid={API_KEY}"
        try:
            response = requests.get(URL)
            response.raise_for_status()
            data = response.json()

            if data["cod"] == 200:
                self.display_weather(data)

        except requests.exceptions.HTTPError as errh:
            match response.status_code:
                case 400:
                    self.display_error("Bad Request: \n Please check your input")
                case 401:
                    self.display_error("Unathorized: \n Invalid API key")
                case 403:
                    self.display_error("Forbidden: \n Acess Denied")
                case 404:
                    self.display_error("Not Found: \n City not found")
                case 500:
                    self.display_error("Internal Server Error: \n Please try again later")
                case 502:
                    self.display_error("Bad gateway: \n Bad response from the server")
                case 503:
                    self.display_error("Service Unavailable: \n Server is down")
                case 504:
                    self.display_error("Gateway Timeout: \n No response from the server")
                case _:
                    self.display_error(f"HTTP Error occured: \n {errh}")
        except requests.exceptions.ConnectionError:
            self.display_error("Connection Error: \n Check your internet connection")
        except requests.exceptions.Timeout:
            self.display_error("Timeout Error: \n The request timed out")
        except requests.exceptions.TooManyRedirects:
            self.display_error("Too Many Redirects: \n Check the URL")
        except requests.exceptions.RequestException as req_error:
            self.display_error(f"Request error ocurred: {req_error}")

    def display_error(self, message):
        self.temperature_label.setStyleSheet("QLabel#temperature_label{font-size: 35px;}")
        self.temperature_label.setText(message)
        self.emoji_label.clear()
        self.description_label.clear()

    def display_weather(self, weather_data):
        self.temperature_label.setStyleSheet("QLabel#temperature_label{font-size: 65px;}")
        temp_k = weather_data["main"]["temp"]
        temp_c = temp_k - 273.15
        weather_id = weather_data["weather"][0]["id"]
        weather_desc = weather_data["weather"][0]["description"]

        self.temperature_label.setText(f"{temp_c:.1f}°C")
        self.description_label.setText(f"{weather_desc}")
        self.emoji_label.setText(self.get_emoji(weather_id))

    @staticmethod
    def get_emoji(weather_id):
        if 200 <= weather_id <= 232:
            return "⛈️"
        elif 300 <= weather_id <= 321:
            return "☁️/🌧️"
        elif 500 <= weather_id <= 531:
            return "🌧️"
        elif 600 <= weather_id <= 622:
            return "🌨️"
        elif 701 <= weather_id <= 741:
            return "🌫️"
        elif weather_id == 762:
            return "🌋"
        elif weather_id == 771:
            return "💨🍃"
        elif weather_id == 781:
            return "🌪️"
        elif weather_id == 800:
            return "☀️"
        elif 801 <= weather_id <= 804:
            return "☁️"
        else:
            return ""

app = QApplication(sys.argv)
window = WeatherApp()

window.show()
sys.exit(app.exec_())