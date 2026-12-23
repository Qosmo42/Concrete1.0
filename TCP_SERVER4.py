import socket

server_socket = socket.socket(socket.AF_INET, socket.SOCK_STREAM)

server_socket.bind(("0.0.0.0", 7186))

server_socket.listen(1)

print("Server is waiting for connection...")

client_socket, address = server_socket.accept()

print("Connected to:", address)

file = open("received_file.txt", "wb")

while True:
    data = client_socket.recv(1024)

    if not data:
        break

    file.write(data)

file.close()

print("File received successfully!")

client_socket.close()
server_socket.close()