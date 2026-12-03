package com.rafiya.agent

import android.content.Intent
import android.os.Bundle
import android.service.voice.VoiceInteractionService

class RafiyaVoiceInteractionService : VoiceInteractionService() {
    override fun onReady() {
        super.onReady()
        AssistantStateStore.setState(
            this,
            AssistantStateStore.getState(this),
            "VoiceInteractionService ready"
        )
    }

    override fun onShutdown() {
        super.onShutdown()
    }
}
