#!/usr/bin/python
"""Run with dbus-run-session -- /usr/bin/python tests/desktop.py PATH_TO_CLOCK.

A private login1 and notification service exercise the real headless binary.
SIGSTOP models a suspended process. This does not suspend the host.
"""
import datetime as dt
import json
import os
from pathlib import Path
import signal
import socket
import stat
import subprocess
import sys
import tempfile
import threading
import time

import dbus
import dbus.mainloop.glib
import dbus.service
from gi.repository import GLib

NOTIFY = 'org.freedesktop.Notifications'
LOGIN = 'org.freedesktop.login1'
MANAGER = LOGIN + '.Manager'


class Notifications(dbus.service.Object):
    def __init__(self, bus):
        super().__init__(bus, '/org/freedesktop/Notifications')
        self.sent = []
        self.closed = []

    @dbus.service.method(NOTIFY, in_signature='susssasa{sv}i', out_signature='u')
    def Notify(self, app, replaces, icon, title, body, actions, hints, timeout):
        self.sent.append((app, title, list(map(str,actions)), hints))
        return len(self.sent)

    @dbus.service.method(NOTIFY, in_signature='u')
    def CloseNotification(self, uid):
        self.closed.append(int(uid))

    @dbus.service.signal(NOTIFY, signature='us')
    def ActionInvoked(self, uid, key):
        pass


class Login(dbus.service.Object):
    @dbus.service.signal(MANAGER, signature='b')
    def PrepareForSleep(self, asleep):
        pass


def until(test, seconds=5):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        try:
            if test():
                return
        except (FileNotFoundError, ConnectionRefusedError):
            pass
        time.sleep(.02)
    raise AssertionError(f"condition timed out at {test.__code__.co_firstlineno}")


def exercise(binary, temp, notifications, login):
    env = dict(os.environ, XDG_RUNTIME_DIR=str(temp), XDG_DATA_HOME=str(temp/'data'),
               DBUS_SYSTEM_BUS_ADDRESS=os.environ['DBUS_SESSION_BUS_ADDRESS'])
    for item in ['DISPLAY','WAYLAND_DISPLAY','HYPRLAND_INSTANCE_SIGNATURE','TZ']:
        env.pop(item, None)
    endpoint = temp/'omarchy-clock.sock'
    saved = temp/'data/omarchy-clock/state.json'

    def query(kind, **kwargs):
        with socket.socket(socket.AF_UNIX) as peer:
            peer.settimeout(3)
            peer.connect(str(endpoint))
            peer.sendall(json.dumps(dict(type=kind, **kwargs)).encode()+b'\n')
            return json.loads(peer.makefile('rb').readline())

    def call(kind, **kwargs):
        reply = query(kind, **kwargs)
        assert reply['kind']=='view', reply
        return reply['view']

    def disk():
        return json.loads(saved.read_text())['state']

    def start():
        proc = subprocess.Popen([binary, '--daemon'], env=env, stderr=subprocess.PIPE, text=True)
        until(lambda: endpoint.exists() and call('get'))
        return proc

    def stop(proc):
        proc.send_signal(signal.SIGCONT)
        proc.terminate()
        try:
            log = proc.communicate(timeout=5)[1]
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()
            raise
        print(log, end='')
        assert proc.returncode == 0, proc.returncode
        return log

    proc = start()
    try:
        assert stat.S_IMODE(endpoint.stat().st_mode)==0o600
        assert stat.S_IMODE(saved.stat().st_mode)==0o600
        assert query('watch',action='start',foo=True)['kind']=='error'
        assert query('createTimer',durationMs=-1,sound='Chime')['kind']=='error'
        assert query('get',other=True)['kind']=='error'
        call('watch',action='start')
        call('createTimer',durationMs=180000,sound='Silent')
        before = call('get')
        stop(proc)
        proc = start()
        after = call('get')
        assert before['instance'] != after['instance'] and before['state']==after['state']
        call('timer',action='cancel',id=after['state']['timers'][0]['id'])
        print('PASS  socket, schema, atomic restart')
        call('createTimer',durationMs=1000,sound='Silent')
        until(lambda: len(notifications.sent)==1)
        name,title,actions,hints = notifications.sent[-1]
        assert name=='Clock' and title=='Timer finished'
        assert actions==['repeat','Repeat','stop','Stop']
        assert int(hints['urgency'])==2
        notifications.ActionInvoked(1,'repeat')
        until(lambda: bool(disk()['timers']))
        until(lambda: len(notifications.sent)==2)
        notifications.ActionInvoked(2,'stop')
        until(lambda: not disk()['alerts'] and not disk()['timers'])
        print('PASS  timer repeat and stop through notification signals')
        wake_at=(dt.datetime.now()+dt.timedelta(seconds=65)).replace(second=0,microsecond=0)
        alarm=call('saveAlarm',input=dict(hour=wake_at.hour,minute=wake_at.minute,days=[],
                                           snooze=9,sound='Silent',label='Resume test'))
        deadline=alarm['state']['alarms'][0]['nextMs']
        assert deadline==int(wake_at.timestamp()*1000)
        call('createTimer',durationMs=2000,sound='Silent')
        before_sleep=json.loads(saved.read_text())['saved']['boot']
        time.sleep(.06)
        login.PrepareForSleep(True)
        until(lambda: json.loads(saved.read_text())['saved']['boot']>before_sleep,1.5)
        print('Simulated sleep until after',wake_at,flush=True)
        proc.send_signal(signal.SIGSTOP)
        time.sleep(max(0,deadline/1000-time.time()+.28))
        assert not disk()['alerts']
        login.PrepareForSleep(False)
        resumed=time.monotonic()
        proc.send_signal(signal.SIGCONT)
        until(lambda: len(disk()['alerts'])==2,1.5)
        print('PASS  coalesced wake, elapsed to durable alerts %.2f ms'%((time.monotonic()-resumed)*1000))
        until(lambda: len(notifications.sent)==4)
        for n,(_,title,actions,_) in enumerate(notifications.sent[2:],3):
            if title=='Alarm':
                assert actions==['snooze','Snooze','stop','Stop']
                notifications.ActionInvoked(n,'snooze')
            else:
                notifications.ActionInvoked(n,'stop')
        until(lambda: not disk()['alerts'])
        assert abs(disk()['alarms'][0]['snoozeUntil'] - int(time.time()*1000) - 540000)<2000
        until(lambda: len(notifications.closed)==4)
        print('PASS  snooze and stop after resume, no stale notifications')
    finally:
        log=stop(proc)
    assert 'rechecked deadlines after resume' in log


def main():
    dbus.mainloop.glib.DBusGMainLoop(set_as_default=True)
    bus=dbus.SessionBus()
    # Do not acquire these names on an actual desktop bus.
    assert not bus.name_has_owner(NOTIFY) and not bus.name_has_owner(LOGIN), 'Use dbus-run-session'
    names=[dbus.service.BusName(name,bus=bus,do_not_queue=True) for name in (NOTIFY,LOGIN,'org.freedesktop.timedate1')]
    notes=Notifications(bus)
    login=Login(bus,'/org/freedesktop/login1')
    loop=GLib.MainLoop()
    thread=threading.Thread(target=loop.run, daemon=True)
    thread.start()
    try:
        with tempfile.TemporaryDirectory(prefix='clock-proof-') as directory:
            exercise(str(Path(sys.argv[1]).resolve()),Path(directory),notes,login)
    finally:
        loop.quit()
        thread.join()
        names.clear()

if __name__=='__main__':
    main()
