import sys
from PyQt5.QtWidgets import QApplication, QMainWindow, QLabel, QWidget, QVBoxLayout, QHBoxLayout, QGridLayout, QPushButton, QCheckBox, QRadioButton, QButtonGroup, QLineEdit
from PyQt5.QtGui import QIcon, QFont, QPixmap, QFontDatabase
from PyQt5.QtCore import Qt, QTimer, QTime

class main_window(QMainWindow):
    def __init__(self):
        super().__init__()
        self.setWindowTitle("this is hard")
        self.setGeometry(450, 250, 400, 300)
        self.setWindowIcon(QIcon("OIP (4).jpg"))

        label = QLabel("Yo", self)
        label.setFont(QFont("Garamond", 35))
        label.setGeometry(0, 0, 400, 100)
        label.setStyleSheet("color:green;"
                            "background-color:red;"
                            "font-weight:bold;"
                            "font-style:italic;"
                            "text-decoration:underline;")
        label.setAlignment(Qt.AlignCenter)

        label_image = QLabel(self)
        label_image.setGeometry(0, 100, 250, 250)
        pixmap = QPixmap("OIP (4).jpg")

        label_image.setPixmap(pixmap)
        label_image.setScaledContents(True)

        label_image.setGeometry((self.width() - label_image.width()) // 2,
                                (self.height() - label_image.height()) // 2,
                                label_image.width(),
                                label_image.height())

app = QApplication(sys.argv)
window = main_window()

window.show()
sys.exit(app.exec_())