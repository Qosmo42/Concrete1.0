// SPDX-License-Identifier: AGPL-3.0-only
// Local OpenAI subset. cpp-httplib owns HTTP framing and cancellation.
// The Python callback only queues ASGI work on the model's event loop.
#define NOMINMAX
#define WIN32_LEAN_AND_MEAN
#include "httplib.h"
#include <pybind11/pybind11.h>
#include <condition_variable>
#include <atomic>
#include <chrono>
#include <deque>
#include <mutex>
#include <memory>
namespace py = pybind11;
using namespace std::chrono_literals;

struct ResponsePipe {
    std::mutex lock;
    std::condition_variable wake;
    std::deque<std::string> chunks;
    int status = 0;
    std::string content_type;
    bool done = false;
    std::atomic<bool> closed{false};
    void start(int code, std::string type) {
        std::lock_guard hold(lock);
        if (status != 0)
            return;
        status = code;
        content_type = type;
        wake.notify_all();
    }
    bool write(py::bytes data) {
        std::lock_guard hold(lock);
        if (closed || done)
            return true;
        if (chunks.size() >= 64)
            return false;
        if (py::len(data))
            chunks.push_back(data.cast<std::string>());
        wake.notify_all();
        return true;
    }
    void finish() {
        std::lock_guard hold(lock);
        if (!status) {
            status = 500;
            content_type = "application/json";
            chunks.push_back("{\"error\":\"Request processing failed\"}");
        }
        done = true;
        wake.notify_all();
    }
};
class Listener {
    httplib::Server server;
    std::atomic<bool> stopping{false};
    py::object callback;

  public:
    explicit Listener(py::object cb) : callback(std::move(cb)) {
        server.new_task_queue = []() { return new httplib::ThreadPool(4); };
        server.set_payload_max_length(64 * 1024 * 1024);
        server.set_write_timeout(20, 0);
        server.set_read_timeout(30, 0);
        server.set_keep_alive_max_count(32);
        auto handler = [this](const httplib::Request& req, httplib::Response& res) {
            auto pipe = std::make_shared<ResponsePipe>();
            if (stopping) {
                res.status = 503;
                return;
            }
            {
                py::gil_scoped_acquire gil;
                try {
                    py::list headers;
                    for (auto& h : req.headers)
                        headers.append(py::make_tuple(py::bytes(h.first), py::bytes(h.second)));
                    callback(pipe, req.method, req.path, headers, py::bytes(req.body),
                             req.remote_port);
                } catch (const py::error_already_set& e) {
                    pipe->finish();
                }
            }
            std::unique_lock hold(pipe->lock);
            while (!pipe->status) {
                pipe->wake.wait_for(hold, 100ms);
                if (stopping || req.is_connection_closed()) {
                    pipe->closed = true;
                    res.status = 503;
                    return;
                }
            }
            res.status = pipe->status;
            res.set_header("Cache-Control", "no-store");
            res.set_chunked_content_provider(
                pipe->content_type,
                [pipe, this, disconnected = req.is_connection_closed](size_t,
                                                                      httplib::DataSink& sink) {
                    std::unique_lock next(pipe->lock);
                    while (!stopping && !pipe->done && pipe->chunks.empty()) {
                        pipe->wake.wait_for(next, 100ms);
                        if (disconnected()) {
                            pipe->closed = true;
                            return false;
                        }
                    }
                    if (stopping || pipe->closed || !sink.is_writable()) {
                        pipe->closed = true;
                        return false;
                    }
                    if (pipe->chunks.empty()) {
                        next.unlock();
                        sink.done();
                        return true;
                    }
                    std::string bytes = std::move(pipe->chunks.front());
                    pipe->chunks.pop_front();
                    next.unlock();
                    if (!sink.write(bytes.data(), bytes.size())) {
                        pipe->closed = true;
                        return false;
                    }
                    return true;
                },
                [pipe](bool) {
                    pipe->closed = true;
                    pipe->wake.notify_all();
                });
        };
        server.Get("/health", handler);
        server.Get("/v1/models", handler);
        server.Post("/v1/chat/completions", handler);
        server.Post("/v1/completions", handler);
    }
    bool serve(int port) { return server.listen("127.0.0.1", port); }
    bool running() { return server.is_running(); }
    void stop() {
        stopping = true;
        server.stop();
    }
};
PYBIND11_MODULE(glimmer_http, m) {
    py::class_<ResponsePipe, std::shared_ptr<ResponsePipe>>(m, "Pipe")
        .def("start", &ResponsePipe::start)
        .def("write", &ResponsePipe::write)
        .def("finish", &ResponsePipe::finish)
        .def_property_readonly("closed", [](ResponsePipe& r) { return r.closed.load(); });
    py::class_<Listener>(m, "Listener")
        .def(py::init<py::object>())
        .def("serve", &Listener::serve, py::call_guard<py::gil_scoped_release>())
        .def("running", &Listener::running)
        .def("stop", &Listener::stop, py::call_guard<py::gil_scoped_release>());
}
