#include <QGuiApplication>
#include <QQmlApplicationEngine>
#include <QQmlContext>
#include <QProcess>
#include <QJsonDocument>
#include <QJsonArray>
#include <QJsonObject>
#include <QVariantList>
#include <QFileInfo>
#include <QCoreApplication>
#include <QDir>
#include <QTextStream>

class Backend : public QObject {
    Q_OBJECT
public:
    explicit Backend(QObject *parent = nullptr) : QObject(parent) {}

    QString scriptPath() const {
        QStringList candidates;
        const QString appDir = qEnvironmentVariable("APPDIR");
        if (!appDir.isEmpty())
            candidates << appDir + "/usr/share/wayland-switcher/wayland-switcher.py";
        QDir d(QCoreApplication::applicationDirPath());
        candidates << d.filePath("../share/wayland-switcher/wayland-switcher.py")
                   << d.filePath("wayland-switcher.py")
                   << "/usr/share/wayland-switcher/wayland-switcher.py"
                   << d.filePath("../src/wayland-switcher.py")
                   << d.filePath("../../src/wayland-switcher.py");
        for (const auto &c : candidates) {
            QFileInfo fi(c);
            if (fi.exists())
                return fi.absoluteFilePath();
        }
        return candidates.first();
    }

    Q_INVOKABLE QVariantList listApps() {
        QProcess p;
        p.start("python3", {scriptPath(), "--list", "--json"});
        p.waitForFinished(10000);
        QVariantList out;
        if (p.exitCode() != 0)
            return out;
        const auto doc = QJsonDocument::fromJson(p.readAllStandardOutput());
        for (const auto &v : doc.array())
            out.append(v.toObject().toVariantMap());
        return out;
    }

    Q_INVOKABLE QString applyApp(const QString &id, const QString &platform) {
        return run({scriptPath(), "--set", id, platform});
    }

    Q_INVOKABLE QString revertApp(const QString &id) {
        return run({scriptPath(), "--revert", id});
    }

private:
    QString run(const QStringList &args) {
        QProcess p;
        p.start("python3", args);
        p.waitForFinished(10000);
        const QString out = QString::fromUtf8(p.readAllStandardOutput()).trimmed();
        const QString err = QString::fromUtf8(p.readAllStandardError()).trimmed();
        if (p.exitCode() != 0)
            return "ERREUR " + (err.isEmpty() ? out : err);
        return out;
    }
};

int main(int argc, char *argv[]) {
    QGuiApplication app(argc, argv);
    app.setApplicationName("wayland-switcher-gui");
    Backend backend;
    const QStringList args = app.arguments();

    if (args.size() >= 2 && args[1] == "--dump") {
        QJsonArray arr;
        for (const auto &v : backend.listApps())
            arr.append(QJsonObject::fromVariantMap(v.toMap()));
        QTextStream(stdout) << QJsonDocument(arr).toJson(QJsonDocument::Compact) << "\n";
        return 0;
    }
    if (args.size() >= 4 && args[1] == "--apply") {
        const QString res = backend.applyApp(args[2], args[3]);
        QTextStream(stdout) << res << "\n";
        return res.startsWith("ERREUR") ? 1 : 0;
    }
    if (args.size() >= 3 && args[1] == "--revert") {
        const QString res = backend.revertApp(args[2]);
        QTextStream(stdout) << res << "\n";
        return res.startsWith("ERREUR") ? 1 : 0;
    }

    QQmlApplicationEngine engine;
    engine.rootContext()->setContextProperty("backend", &backend);
    engine.load(QUrl("qrc:/Main.qml"));
    if (engine.rootObjects().isEmpty())
        return 1;
    return app.exec();
}

#include "main.moc"
