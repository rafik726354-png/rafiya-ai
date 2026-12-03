package com.rafiya.agent

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build

class RafiyaApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        createNotificationChannels()
    }

    private fun createNotificationChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = getSystemService(NotificationManager::class.java)
            val assistantChannel = NotificationChannel(
                CHANNEL_ASSISTANT_ID,
                getString(R.string.channel_assistant_name),
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = getString(R.string.channel_assistant_desc)
                setShowBadge(false)
            }
            manager?.createNotificationChannel(assistantChannel)
        }
    }

    companion object {
        const val CHANNEL_ASSISTANT_ID = "rafiya_assistant_fg"
    }
}
