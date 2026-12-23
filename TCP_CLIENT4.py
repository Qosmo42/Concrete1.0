import socket

client_socket = socket.socket(socket.AF_INET, socket.SOCK_STREAM)

client_socket.connect(("127.0.0.1", 7186))

filename = input("Enter file name: ")

file = open(filename, "rb")

while True:
    data = file.read(1024)

    if not data:
        break

    client_socket.sendall(data)

file.close()

client_socket.shutdown(socket.SHUT_WR)

print("File sent successfully!")

client_socket.close()