import QtQuick
import QtQuick.Controls
import QtQuick.Layouts

ApplicationWindow {
    id: win
    width: 840
    height: 660
    minimumWidth: 660
    minimumHeight: 480
    visible: true
    title: "Wayland / X11 Switcher"
    color: "#10141a"

    property var apps: []
    property var pending: ({})
    property string status: "Prêt."

    function reload() {
        apps = backend.listApps()
        pending = ({})
        status = apps.length + " application(s) détectée(s)."
    }

    function countPending() {
        var n = 0
        for (var i = 0; i < apps.length; i++) {
            var a = apps[i]
            if (pending[a.id] !== undefined && pending[a.id] !== a.current)
                n++
        }
        return n
    }

    function choose(a, plat) {
        var p = Object.assign({}, pending)
        if (plat === a.current)
            delete p[a.id]
        else
            p[a.id] = plat
        pending = p
    }

    function applyAll() {
        var done = 0
        var errs = []
        for (var i = 0; i < apps.length; i++) {
            var a = apps[i]
            if (pending[a.id] !== undefined && pending[a.id] !== a.current) {
                var res = backend.applyApp(a.id, pending[a.id])
                if (res.indexOf("ERREUR") === 0)
                    errs.push(a.name + " : " + res)
                else
                    done++
            }
        }
        reload()
        status = done + " application(s) mise(s) à jour. Redémarre-les pour appliquer."
        if (errs.length > 0)
            status += "  Erreurs : " + errs.join(" ; ")
    }

    function revertOne(a) {
        var res = backend.revertApp(a.id)
        reload()
        status = a.name + " : " + res
    }

    Component.onCompleted: reload()

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 22
        spacing: 14

        RowLayout {
            Layout.fillWidth: true
            spacing: 12
            ColumnLayout {
                spacing: 2
                Text {
                    text: "Wayland / X11 Switcher"
                    color: "#f2f5f8"
                    font.pixelSize: 24
                    font.bold: true
                    font.family: "JetBrainsMono Nerd Font"
                }
                Text {
                    text: "Choisis la plateforme de chaque application. Applique, puis relance l'application."
                    color: "#8a97a8"
                    font.pixelSize: 12
                }
            }
            Item { Layout.fillWidth: true }
            Rectangle {
                radius: 12
                color: "#18202b"
                border.color: "#2a3545"
                border.width: 1
                implicitWidth: 110
                implicitHeight: 34
                Text {
                    anchors.centerIn: parent
                    text: win.apps.length + " apps"
                    color: "#cfe1f5"
                    font.pixelSize: 12
                    font.bold: true
                }
            }
        }

        Rectangle {
            Layout.fillWidth: true
            Layout.fillHeight: true
            radius: 14
            color: "#0c1016"
            border.color: "#1f2a38"
            border.width: 1
            clip: true

            ListView {
                id: list
                anchors.fill: parent
                anchors.margins: 8
                spacing: 6
                model: win.apps
                clip: true
                ScrollBar.vertical: ScrollBar { policy: ScrollBar.AsNeeded }

                delegate: Rectangle {
                    id: row
                    width: list.width - 14
                    height: 66
                    radius: 10
                    property var app: modelData
                    property bool changed: win.pending[app.id] !== undefined && win.pending[app.id] !== app.current
                    property string selected: win.pending[app.id] !== undefined ? win.pending[app.id] : app.current
                    color: changed ? "#172234" : (mouse.containsMouse ? "#141b25" : "#10161e")
                    border.width: 1
                    border.color: changed ? "#3584e4" : "#1c2633"

                    MouseArea {
                        id: mouse
                        anchors.fill: parent
                        hoverEnabled: true
                        acceptedButtons: Qt.NoButton
                    }

                    RowLayout {
                        anchors.fill: parent
                        anchors.leftMargin: 14
                        anchors.rightMargin: 10
                        spacing: 12

                        ColumnLayout {
                            Layout.fillWidth: true
                            spacing: 1
                            Text {
                                text: row.app.name
                                color: "#eef3f8"
                                font.pixelSize: 15
                                font.bold: true
                                elide: Text.ElideRight
                                Layout.fillWidth: true
                            }
                            Text {
                                text: row.app.id + "  ·  " + row.app.family + (row.app.managed ? "  ·  géré" : "")
                                color: "#7f8ea3"
                                font.pixelSize: 11
                                font.family: "JetBrainsMono Nerd Font"
                            }
                        }

                        Rectangle {
                            visible: row.app.current !== "auto"
                            radius: 6
                            color: "#1a2533"
                            implicitWidth: curTxt.implicitWidth + 14
                            implicitHeight: 22
                            Text {
                                id: curTxt
                                anchors.centerIn: parent
                                text: "actuel : " + row.app.current
                                color: "#9fb3c8"
                                font.pixelSize: 10
                            }
                        }

                        Rectangle {
                            radius: 9
                            color: "#0b1017"
                            border.color: "#263243"
                            border.width: 1
                            implicitWidth: 168
                            implicitHeight: 36
                            Row {
                                anchors.fill: parent
                                anchors.margins: 3
                                spacing: 3
                                Repeater {
                                    model: [
                                        { label: "Wayland", value: "wayland", col: "#3584e4" },
                                        { label: "X11", value: "x11", col: "#ff7800" }
                                    ]
                                    Rectangle {
                                        width: 79
                                        height: 30
                                        radius: 7
                                        color: row.selected === modelData.value ? modelData.col : "transparent"
                                        Text {
                                            anchors.centerIn: parent
                                            text: modelData.label
                                            font.pixelSize: 12
                                            font.bold: row.selected === modelData.value
                                            color: row.selected === modelData.value ? "#ffffff" : "#9fb3c8"
                                        }
                                        MouseArea {
                                            anchors.fill: parent
                                            cursorShape: Qt.PointingHandCursor
                                            onClicked: win.choose(row.app, modelData.value)
                                        }
                                    }
                                }
                            }
                        }

                        Rectangle {
                            visible: row.app.managed
                            width: 30
                            height: 30
                            radius: 8
                            color: revertMouse.containsMouse ? "#2a3545" : "#151d28"
                            border.color: "#263243"
                            border.width: 1
                            Text {
                                anchors.centerIn: parent
                                text: "↺"
                                color: "#cfe1f5"
                                font.pixelSize: 15
                            }
                            MouseArea {
                                id: revertMouse
                                anchors.fill: parent
                                hoverEnabled: true
                                cursorShape: Qt.PointingHandCursor
                                onClicked: win.revertOne(row.app)
                            }
                        }
                    }
                }
            }
        }

        RowLayout {
            Layout.fillWidth: true
            spacing: 10
            Text {
                Layout.fillWidth: true
                text: win.status
                color: "#9fb3c8"
                font.pixelSize: 12
                elide: Text.ElideRight
            }
            Rectangle {
                radius: 8
                color: "#18202b"
                border.color: "#2a3545"
                border.width: 1
                implicitWidth: 100
                implicitHeight: 36
                Text {
                    anchors.centerIn: parent
                    text: "Recharger"
                    color: "#cfe1f5"
                    font.pixelSize: 12
                }
                MouseArea {
                    anchors.fill: parent
                    cursorShape: Qt.PointingHandCursor
                    onClicked: win.reload()
                }
            }
            Rectangle {
                radius: 8
                color: win.countPending() > 0 ? "#3584e4" : "#1a2533"
                border.color: win.countPending() > 0 ? "#5aa0f0" : "#263243"
                border.width: 1
                implicitWidth: 190
                implicitHeight: 36
                Text {
                    anchors.centerIn: parent
                    text: win.countPending() > 0 ? "Appliquer (" + win.countPending() + ")" : "Appliquer"
                    color: win.countPending() > 0 ? "#ffffff" : "#6f8095"
                    font.pixelSize: 12
                    font.bold: true
                }
                MouseArea {
                    anchors.fill: parent
                    enabled: win.countPending() > 0
                    cursorShape: win.countPending() > 0 ? Qt.PointingHandCursor : Qt.ArrowCursor
                    onClicked: win.applyAll()
                }
            }
        }
    }
}
