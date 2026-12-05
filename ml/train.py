import json
import os
from collections import Counter
import joblib
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline
from sklearn.model_selection import train_test_split
from sklearn.metrics import classification_report

DATA_PATH = os.path.join("data", "training_items.json")

with open(DATA_PATH, "r", encoding="utf-8") as f:
    records = json.load(f)

print(f"Loaded {len(records)} training items.")
print("Category distribution:", dict(Counter(r["category"] for r in records)))
print("Unit distribution:", dict(Counter(r["unit"] for r in records)))

X = [f"{r['vendorId']} {r['text']}".strip() for r in records]
y_cat = [r["category"] for r in records]
y_unit = [r["unit"] for r in records]

def train_classifier(X_data, y_data, label_name):
    counts = Counter(y_data)
    can_stratify = len(counts) > 1 and min(counts.values()) >= 2

    if len(X_data) >= 10 and len(counts) > 1:
        X_train, X_test, y_train, y_test = train_test_split(
            X_data,
            y_data,
            test_size=0.2,
            random_state=42,
            stratify=y_data if can_stratify else None,
        )
    else:
        X_train, X_test, y_train, y_test = X_data, X_data, y_data, y_data

    pipeline = Pipeline([
        ("tfidf", TfidfVectorizer(ngram_range=(1, 2), min_df=1, sublinear_tf=True)),
        ("clf", LogisticRegression(max_iter=1000, class_weight="balanced")),
    ])
    pipeline.fit(X_train, y_train)

    print(f"\n--- {label_name} Evaluation ---")
    print(classification_report(y_test, pipeline.predict(X_test), zero_division=0))

    pipeline.fit(X_data, y_data)
    return pipeline

os.makedirs("models", exist_ok=True)

if len(set(y_cat)) > 1:
    cat_model = train_classifier(X, y_cat, "Category")
    joblib.dump(cat_model, os.path.join("models", "category_model.joblib"))
    print("Saved models/category_model.joblib")
else:
    cat_default = y_cat[0] if y_cat else "Foam"
    joblib.dump(cat_default, os.path.join("models", "category_model.joblib"))
    print(f"Only 1 category found ({cat_default}); saved default fallback.")

if len(set(y_unit)) > 1:
    unit_model = train_classifier(X, y_unit, "Unit")
    joblib.dump(unit_model, os.path.join("models", "unit_model.joblib"))
    print("Saved models/unit_model.joblib")
else:
    unit_default = y_unit[0] if y_unit else "Piece"
    joblib.dump(unit_default, os.path.join("models", "unit_model.joblib"))
    print(f"Only 1 unit found ({unit_default}); saved default fallback.")