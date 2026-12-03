package com.rafiya.agent

import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat

class AssistantForegroundService : Service() {

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                AssistantStateStore.setState(this, AssistantServiceState.STOPPED, "")
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_PAUSE -> {
                AssistantStateStore.setState(
                    this,
                    AssistantServiceState.PAUSED,
                    intent.getStringExtra(EXTRA_TASK_SUMMARY)
                )
                promoteToForeground(AssistantServiceState.PAUSED)
                return START_STICKY
            }
            ACTION_UPDATE_TASK -> {
                val summary = intent.getStringExtra(EXTRA_TASK_SUMMARY) ?: ""
                val current = AssistantStateStore.getState(this)
                val targetState = if (current == AssistantServiceState.STOPPED) {
                    AssistantServiceState.RUNNING
                } else {
                    current
                }
                AssistantStateStore.setState(this, targetState, summary)
                promoteToForeground(targetState)
                return START_STICKY
            }
            ACTION_START, ACTION_RESUME, null -> {
                val restoredState = if (intent == null) {
                    AssistantStateStore.getState(this).let {
                        if (it == AssistantServiceState.STOPPED) AssistantServiceState.RUNNING else it
                    }
                } else {
                    AssistantServiceState.RUNNING
                }
                val summary = intent?.getStringExtra(EXTRA_TASK_SUMMARY)
                AssistantStateStore.setState(this, restoredState, summary)
                promoteToForeground(restoredState)
                return START_STICKY
            }
        }
        return START_STICKY
    }

    private fun promoteToForeground(state: AssistantServiceState) {
        val notification = buildNotification(state)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val hasMic = ContextCompat.checkSelfPermission(
                this,
                android.Manifest.permission.RECORD_AUDIO
            ) == PackageManager.PERMISSION_GRANTED
            val fgType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                if (hasMic && state == AssistantServiceState.RUNNING) {
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
                } else {
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
                }
            } else {
                ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
            }
            startForeground(NOTIFICATION_ID, notification, fgType)
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun buildNotification(state: AssistantServiceState): Notification {
        val openIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val openPending = PendingIntent.getActivity(
            this,
            0,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val toggleAction = if (state == AssistantServiceState.PAUSED) {
            ACTION_RESUME
        } else {
            ACTION_PAUSE
        }
        val toggleLabel = if (state == AssistantServiceState.PAUSED) "Resume" else "Pause"
        val toggleIntent = Intent(this, AssistantForegroundService::class.java).apply {
            action = toggleAction
        }
        val togglePending = PendingIntent.getService(
            this,
            1,
            toggleIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val stopIntent = Intent(this, AssistantForegroundService::class.java).apply {
            action = ACTION_STOP
        }
        val stopPending = PendingIntent.getService(
            this,
            2,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val summary = AssistantStateStore.getTaskSummary(this)
        val contentText = when {
            state == AssistantServiceState.PAUSED -> "Paused · Tap Resume when ready (no background mic capture)"
            summary.isNotBlank() -> "Active · $summary"
            else -> "Ready · Tap to open workspace or press Voice"
        }

        return NotificationCompat.Builder(this, RafiyaApplication.CHANNEL_ASSISTANT_ID)
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentTitle("RAFIYA AI Personal Assistant")
            .setContentText(contentText)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(openPending)
            .addAction(0, toggleLabel, togglePending)
            .addAction(0, "Stop", stopPending)
            .build()
    }

    companion object {
        const val NOTIFICATION_ID = 4102
        const val ACTION_START = "com.rafiya.agent.action.START"
        const val ACTION_PAUSE = "com.rafiya.agent.action.PAUSE"
        const val ACTION_RESUME = "com.rafiya.agent.action.RESUME"
        const val ACTION_STOP = "com.rafiya.agent.action.STOP"
        const val ACTION_UPDATE_TASK = "com.rafiya.agent.action.UPDATE_TASK"
        const val EXTRA_TASK_SUMMARY = "extra_task_summary"

        fun sendCommand(context: Context, action: String, summary: String? = null) {
            val intent = Intent(context, AssistantForegroundService::class.java).apply {
                this.action = action
                if (summary != null) putExtra(EXTRA_TASK_SUMMARY, summary)
            }
            if (action == ACTION_STOP) {
                context.startService(intent)
            } else {
                ContextCompat.startForegroundService(context, intent)
            }
        }
    }
}
