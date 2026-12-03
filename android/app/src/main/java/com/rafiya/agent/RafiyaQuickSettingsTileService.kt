package com.rafiya.agent

import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService

class RafiyaQuickSettingsTileService : TileService() {

    override fun onStartListening() {
        super.onStartListening()
        refreshTile()
    }

    override fun onClick() {
        super.onClick()
        val current = AssistantStateStore.getState(this)
        if (current == AssistantServiceState.RUNNING) {
            AssistantForegroundService.sendCommand(this, AssistantForegroundService.ACTION_PAUSE)
        } else {
            AssistantForegroundService.sendCommand(
                this,
                AssistantForegroundService.ACTION_START,
                "Quick Settings Assistant Active"
            )
        }
        refreshTile()
    }

    private fun refreshTile() {
        val tile = qsTile ?: return
        val state = AssistantStateStore.getState(this)
        tile.state = if (state == AssistantServiceState.RUNNING) {
            Tile.STATE_ACTIVE
        } else {
            Tile.STATE_INACTIVE
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            tile.subtitle = when (state) {
                AssistantServiceState.RUNNING -> "Active"
                AssistantServiceState.PAUSED -> "Paused"
                AssistantServiceState.STOPPED -> "Tap to Start"
            }
        }
        tile.updateTile()
    }
}
