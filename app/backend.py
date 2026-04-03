import os
import re
import torch
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from transformers import AutoTokenizer, AutoModel, pipeline
from sklearn.metrics.pairwise import cosine_similarity

app = FastAPI()

# Allow CORS for frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# -------------------------------------------------------------
# 1. Summarization Logic (from summarize.py)
# -------------------------------------------------------------
arabert_model_id = "aubmindlab/bert-base-arabertv2"
arabic_tokenizer = AutoTokenizer.from_pretrained(arabert_model_id)
arabic_encoder = AutoModel.from_pretrained(arabert_model_id)

def compute_embedding(text_input, max_tokens=128):
    encoded_input = arabic_tokenizer(
        text_input,
        return_tensors="pt",
        truncation=True,
        max_length=max_tokens,
        padding=True
    )
    with torch.no_grad():
        model_output = arabic_encoder(**encoded_input)
    vector = model_output.last_hidden_state.mean(dim=1)
    return vector.numpy()

def article_to_sentences(text_article):
    if not isinstance(text_article, str):
        return []
    cleaned_text = re.sub(r'\s+', ' ', text_article).strip()
    sentences_list = re.split(r'[.!؟]\s*', cleaned_text)
    return [x.strip() for x in sentences_list if x.strip()]

def limit_sentence_words(text_sentence, word_limit=20):
    token_list = text_sentence.split()
    if len(token_list) <= word_limit:
        return text_sentence
    return " ".join(token_list[:word_limit]) + "..."

def generate_summary(text_article, sentence_count=2, word_limit_sentence=40):
    sentence_collection = article_to_sentences(text_article)
    if len(sentence_collection) == 0:
        return ""
    if len(sentence_collection) <= sentence_count:
        return " . ".join([limit_sentence_words(s, word_limit_sentence) for s in sentence_collection])
    
    full_text_embedding = compute_embedding(" ".join(sentence_collection))
    scoring_list = []
    
    for idx, sent in enumerate(sentence_collection):
        sent_embedding = compute_embedding(sent)
        similarity_value = cosine_similarity(sent_embedding, full_text_embedding)[0][0]
        penalty_length = len(sent.split()) / 50
        adjusted_score = similarity_value - (0.1 * penalty_length)
        scoring_list.append((idx, sent, adjusted_score))
        
    best_sentences = sorted(scoring_list, key=lambda x: x[2], reverse=True)[:sentence_count]
    best_sentences = sorted(best_sentences, key=lambda x: x[0])
    
    return " . ".join([limit_sentence_words(s, word_limit_sentence) for _, s, _ in best_sentences])

# -------------------------------------------------------------
# 2. Classification Logic (using local checkpoint)
# -------------------------------------------------------------
import os
checkpoint_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "checkpoint-19419")

# Load pipeline with local checkpoint, and AraBERT tokenizer since tokenizer wasn't saved in checkpoint
classifier = None
load_error = ""
if os.path.exists(checkpoint_dir):
    try:
        classifier = pipeline("text-classification", model=checkpoint_dir, tokenizer=arabert_model_id, device=-1)
    except Exception as e:
        load_error = str(e)
        print(f"FAILED TO LOAD CLASSIFIER: {e}")
else:
    load_error = f"Directory not found: {checkpoint_dir}"

labels_map = sorted([
    'Business', 'Culture', 'Events', 'Immigrants', 
    'International', 'Policy', 'Religion', 'Society', 'Sport'
])

class AnalyzeRequest(BaseModel):
    text: str

@app.post("/analyze")
def analyze_article(req: AnalyzeRequest):
    if not req.text.strip():
        raise HTTPException(status_code=400, detail="يجب إدخال نص المقال") # "Text must be entered"
    
    text = req.text.strip()
    
    # Predict Category
    category = "Unknown"
    if not classifier:
        category = f"Model Load Error: {load_error}"
    else:
        try:
            # Predict only relying on the first 512 tokens to avoid length errors
            result = classifier(text, truncation=True, max_length=512)
            label = result[0]['label']
            if label.startswith("LABEL_"):
                idx = int(label.replace("LABEL_", ""))
                if idx < len(labels_map):
                    category = labels_map[idx]
                else:
                    category = label
            else:
                category = label
        except Exception as e:
            category = f"Error: {str(e)}"

    # Generate Summary
    try:
        summary = generate_summary(text, sentence_count=3, word_limit_sentence=40)
    except Exception as e:
        summary = f"Error generating summary: {str(e)}"
        
    return {
        "category": category,
        "summary": summary
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
