package com.rafiya.agent

import android.content.Context

enum class AssistantServiceState(val wireValue: String) {
    STOPPED("stopped"),
    RUNNING("running"),
    PAUSED("paused");

    companion object {
        fun fromWire(value: String?): AssistantServiceState {
            return entries.firstOrNull { it.wireValue == value } ?: STOPPED
        }
    }
}

object AssistantStateStore {
    private const val PREFS_NAME = "rafiya_assistant_prefs"
    private const val KEY_STATE = "service_state"
    private const val KEY_TASK_SUMMARY = "active_task_summary"
    private const val KEY_UPDATED_AT = "updated_at_ms"

    fun getState(context: Context): AssistantServiceState {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return AssistantServiceState.fromWire(prefs.getString(KEY_STATE, null))
    }

    fun setState(context: Context, state: AssistantServiceState, taskSummary: String? = null) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit().apply {
            putString(KEY_STATE, state.wireValue)
            putLong(KEY_UPDATED_AT, System.currentTimeMillis())
            if (taskSummary != null) {
                putString(KEY_TASK_SUMMARY, taskSummary.take(180))
            }
            apply()
        }
    }

    fun getTaskSummary(context: Context): String {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return prefs.getString(KEY_TASK_SUMMARY, "") ?: ""
    }
}
