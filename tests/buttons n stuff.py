import sys
from PyQt5.QtWidgets import QApplication, QMainWindow, QLabel, QWidget, QVBoxLayout, QHBoxLayout, QGridLayout, QPushButton

class main_window(QMainWindow):
    def __init__(self):
        super().__init__()
        self.button = QPushButton("skibidi", self)
        self.label = QLabel("yoo", self)
        self.setGeometry(300, 300, 300, 300)
        self.initUI()

    def initUI(self):
        """
        central_widget = QWidget()
        self.setCentralWidget(central_widget)

        label1 = QLabel("skibidi",self)
        label2 = QLabel("no skibidi", self)

        label1.setStyleSheet("background-color: red")
        label2.setStyleSheet("background-color: green")

        # Or hbox for horizontal stripes; hbox = QHBoxLayout
        vbox = QVBoxLayout()
        vbox.addWidget(label1)
        vbox.addWidget(label2)

        central_widget.setLayout(vbox)

        # //////////////////////

        grid = QGridLayout()

        grid.addWidget(label1, 0, 0)
        grid.addWidget(label2, 1, 0)

        central_widget.setLayout(grid)
        """
        self.button.setGeometry(150, 200, 200, 100)
        self.button.setStyleSheet("background-color: green")
        self.button.clicked.connect(self.onclick)

        self.label.setGeometry(0, 0, 100, 100)

    def onclick(self):
        print("button was clicked")
        self.button.setText("no skibidi")
        self.label.setText("bye")
        # self.button.setDisabled(True)


app = QApplication(sys.argv)
window = main_window()

window.show()
sys.exit(app.exec_())