import QtCore
import QtQuick
import Quickshell
import Quickshell.Wayland

ShellRoot {
    Variants {
        model: Quickshell.screens
        PanelWindow {
            id: panel
            required property var modelData
            screen: modelData
            anchors { top: true; bottom: true; left: true; right: true }
            color: "transparent"
            exclusionMode: ExclusionMode.Ignore
            mask: Region { item: frame }
            Settings {
                id: saved
                location: StandardPaths.writableLocation(StandardPaths.GenericConfigLocation) + "/omarchy-clock-widget.ini"
                category: panel.modelData.name
                property real horizontal: -1
                property real vertical: -1
                property int diameter: 178
            }
            function clamp(value, low, high) {
                return Math.max(low, Math.min(value, high))
            }
            function move(left, top) {
                saved.horizontal = clamp(left / Math.max(1, width - frame.width), 0, 1)
                saved.vertical = clamp(top / Math.max(1, height - frame.height), 0, 1)
            }
            function resize(size, left, top) {
                saved.diameter = Math.round(clamp(size, 80, Math.min(width, height)))
                move(left, top)
            }
            WlrLayershell.namespace: "omarchy-clock-widget"
            WlrLayershell.layer: WlrLayer.Bottom
            WlrLayershell.keyboardFocus: WlrKeyboardFocus.None

            Item {
                id: frame
                width: Math.min(saved.diameter, panel.width, panel.height)
                height: width
                x: Math.round(saved.horizontal < 0 ? Math.max(0, panel.width-width-32) : saved.horizontal*(panel.width-width))
                y: Math.round(saved.vertical < 0 ? Math.min(54, panel.height-height) : saved.vertical*(panel.height-height))
                Rectangle {
                    id: dial
                    width: 178
                    height: 178
                    transformOrigin: Item.TopLeft
                    scale: frame.width / width
                    radius: width / 2
                    color: "#000000"
                    border.color: "#555555"
                    border.width: 1
                    SystemClock { id: clock; precision: SystemClock.Seconds }
                    Repeater {
                        model: 60
                        Item {
                            required property int index
                            anchors.fill: parent
                            rotation: index * 6
                            Rectangle {
                                anchors.horizontalCenter: parent.horizontalCenter
                                y: 6
                                width: index % 5 === 0 ? 2 : 1
                                height: index % 5 === 0 ? 8 : 4
                                radius: 1
                                color: index % 5 === 0 ? "white" : "#777777"
                            }
                        }
                    }
                    Repeater {
                        model: ["12", "3", "6", "9"]
                        Text {
                            required property int index
                            required property string modelData
                            text: modelData
                            color: "white"
                            font.pixelSize: 17
                            x: (dial.width - width)/2 + Math.sin(index*Math.PI/2)*63
                            y: (dial.height - height)/2 - Math.cos(index*Math.PI/2)*63
                        }
                    }
                    component Hand: Item {
                        property real length
                        property real thickness
                        property color ink: "white"
                        anchors.fill: parent
                        Rectangle {
                            x: (parent.width-width)/2
                            y: parent.height/2-parent.length
                            width: parent.thickness
                            height: parent.length+5
                            radius: width/2
                            color: parent.ink
                            antialiasing: true
                        }
                    }
                    Hand { length: 42; thickness: 5; rotation: clock.hours*30+clock.minutes/2 }
                    Hand { length: 61; thickness: 3; rotation: clock.minutes*6+clock.seconds/10 }
                    Hand { length: 76; thickness: 1.3; ink: "#bcbcbc"; rotation: clock.seconds*6 }
                    Rectangle { anchors.centerIn: parent; width: 8; height: 8; radius: 4; color: "white" }
                }
                MouseArea {
                    id: gesture
                    anchors.fill: parent
                    hoverEnabled: true
                    preventStealing: true
                    property bool sizing: false
                    property point start
                    property point origin
                    property real originalSize
                    function onGrip(x, y) { return x >= width-24 && y >= height-24 }
                    cursorShape: sizing || onGrip(mouseX, mouseY) ? Qt.SizeFDiagCursor :
                                 pressed ? Qt.ClosedHandCursor : Qt.OpenHandCursor
                    onPressed: mouse => {
                        sizing = onGrip(mouse.x, mouse.y)
                        start = mapToItem(null, mouse.x, mouse.y)
                        origin = Qt.point(frame.x, frame.y)
                        originalSize = frame.width
                    }
                    onPositionChanged: mouse => {
                        if (!pressed) return
                        const point = mapToItem(null, mouse.x, mouse.y)
                        const dx = point.x-start.x, dy = point.y-start.y
                        if (sizing) panel.resize(originalSize+(dx+dy)/2, origin.x, origin.y)
                        else panel.move(origin.x+dx, origin.y+dy)
                    }
                    onReleased: { sizing = false; saved.sync() }
                    onCanceled: { sizing = false; saved.sync() }
                    onWheel: wheel => {
                        const delta = wheel.angleDelta.y / 120 || wheel.pixelDelta.y / 32
                        panel.resize(frame.width * Math.pow(1.10, delta), frame.x, frame.y)
                        saved.sync()
                    }
                }
                Rectangle {
                    anchors { right: parent.right; bottom: parent.bottom }
                    visible: gesture.containsMouse || gesture.pressed
                    width: 22; height: 22; radius: 11
                    color: "#272727"
                    Text { anchors.centerIn: parent; text: "↘"; color: "white"; font.pixelSize: 15 }
                }
            }
        }
    }
}
