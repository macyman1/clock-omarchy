import QtQuick
import Quickshell
import Quickshell.Wayland

ShellRoot {
    Variants {
        model: Quickshell.screens
        PanelWindow {
            required property var modelData
            screen: modelData
            anchors { top: true; right: true }
            margins { top: 54; right: 32 }
            implicitWidth: 178
            implicitHeight: 178
            color: "transparent"
            exclusionMode: ExclusionMode.Ignore
            mask: Region {}
            WlrLayershell.namespace: "omarchy-clock-widget"
            WlrLayershell.layer: WlrLayer.Bottom
            WlrLayershell.keyboardFocus: WlrKeyboardFocus.None

            Rectangle {
                id: dial
                anchors.fill: parent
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
        }
    }
}
