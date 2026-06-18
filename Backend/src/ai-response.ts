import 'dotenv/config'
import express from "express";
import { OpenRouter } from "@openrouter/sdk";
import { BASE_PROMPT, getSystemPrompt } from "./prompts.js";

const app = express();
app.use(express.json());

const openrouter = new OpenRouter({
      apiKey:  process.env.OPENROUTER_API_KEY!,
    });

app.post('/ask', async (req, res) => {
  const prompt = req.body.prompt;

  try {
    const stream = await openrouter.chat.send({
        chatGenerationParams: {
          model: "nvidia/nemotron-3-super-120b-a12b:free",
          messages: [
            {
              role: "user",
              content:`${BASE_PROMPT} ${prompt} `
            },{
              role:'system',
              content: `${getSystemPrompt}`
            }
          ],
          stream: true,
        },
      });
    console.log("it good")
      let response = "";
    
      // Accumulate the full response first
      for await (const chunk of stream) {
        const content = chunk.choices[0]?.delta?.content;
        if (content) {
          console.log(`it good here ${content}`)
          response += content;
          process.stdout.write(content);

          console.log(`the respose id good ${response}`)
        }
        if (chunk.usage) {
          console.log("\nUsage:", chunk.usage);
        }
      }
    res.send(response)

  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Something went wrong" });
  }
});

app.listen(3000, () => console.log("Server running on port 3000"));