package com.watanai.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import okhttp3.*
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.IOException

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { WatanChat { action -> runOnUiThread(action) } }
    }
}

@Composable
fun WatanChat(onUi: (() -> Unit) -> Unit) {
    var input by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var messages by remember { mutableStateOf(listOf("WATAN AI: أهلاً بك! أنا مساعدك الذكي. اكتب سؤالك للبدء.")) }
    val client = remember { OkHttpClient() }
    MaterialTheme {
        Column(Modifier.fillMaxSize().padding(16.dp)) {
            Text("WATAN AI", style = MaterialTheme.typography.headlineMedium)
            Text("بواسطة محمد جمعة", style = MaterialTheme.typography.bodySmall)
            Spacer(Modifier.height(12.dp))
            LazyColumn(Modifier.weight(1f), reverseLayout = true) {
                items(messages.reversed()) { Text(it, Modifier.fillMaxWidth().padding(vertical = 8.dp)) }
            }
            OutlinedTextField(input, { input = it }, Modifier.fillMaxWidth(), label = { Text("اكتب رسالتك...") })
            Button(onClick = {
                val q = input.trim()
                if (q.isNotEmpty() && !busy) {
                    messages = messages + "أنت: $q"; input = ""; busy = true
                    val body = JSONObject().put("message", q).put("history", org.json.JSONArray()).toString().toRequestBody("application/json".toMediaType())
                    val req = Request.Builder().url("${BuildConfig.API_BASE_URL}/v1/chat").post(body).build()
                    client.newCall(req).enqueue(object : Callback {
                        override fun onFailure(call: Call, e: IOException) {
                            onUi { messages = messages + "WATAN AI: تعذر الاتصال بالخادم. تأكد من نشر الخادم."; busy = false }
                        }
                        override fun onResponse(call: Call, response: Response) {
                            val answer = try { JSONObject(response.body?.string().orEmpty()).optString("reply", "لم يصل رد صالح.") } catch (_: Exception) { "حدث خطأ في قراءة الرد." }
                            onUi { messages = messages + "WATAN AI: $answer"; busy = false }
                        }
                    })
                }
            }, enabled = !busy, modifier = Modifier.fillMaxWidth()) { Text(if (busy) "جاري الرد..." else "إرسال") }
        }
    }
}
