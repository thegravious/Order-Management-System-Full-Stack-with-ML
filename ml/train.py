
import json
import os
from collections import Counter

import joblib
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline


BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_FILE = os.path.join(BASE_DIR, "data", "training_items.json")
MODEL_DIR = os.path.join(BASE_DIR, "models")

FIELDS = [
    "description",
    "size",
    "density",
    "quantity",
    "unit",
    "category",
]

os.makedirs(MODEL_DIR, exist_ok=True)


def load_training_data():
    if not os.path.exists(DATA_FILE):
        raise FileNotFoundError(
            f"Training data not found: {DATA_FILE}"
        )

    with open(DATA_FILE, "r", encoding="utf-8") as file:
        records = json.load(file)

    if not isinstance(records, list):
        raise ValueError("Training data must contain a JSON list.")

    return records


def build_text(item):
    """
    Use original OCR values as model inputs.
    Never include corrected target values in the input.
    """
    original = item.get("original") or {}

    parts = [
        original.get("description", ""),
        original.get("size", ""),
        original.get("density", ""),
        original.get("quantity", ""),
        original.get("unit", ""),
        item.get("vendorId", ""),
    ]

    return " ".join(
        str(value).strip()
        for value in parts
        if value is not None and str(value).strip()
    )


def remove_old_model(field):
    model_path = os.path.join(
        MODEL_DIR,
        f"{field}_model.joblib"
    )

    if os.path.exists(model_path):
        os.remove(model_path)


def train_field(records, field):
    training_rows = []

    for item in records:
        # Historical orders are never training examples.
        if item.get("source") != "verified_correction":
            continue

        if item.get("verified") is not True:
            continue

        verified_fields = item.get("verifiedFields") or []

        if field not in verified_fields:
            continue

        original = item.get("original") or {}
        corrected = item.get("corrected") or {}

        text = build_text(item)
        label = corrected.get(field)

        if label is None:
            continue

        label = str(label).strip()

        if text and label:
            training_rows.append((text, label))

    if not training_rows:
        print(f"{field}: skipped — no verified examples.")
        return

    X = [row[0] for row in training_rows]
    y = [row[1] for row in training_rows]

    label_counts = Counter(y)

    # A classifier needs at least two different labels.
    if len(label_counts) < 2:
        print(
            f"{field}: skipped — only one distinct label "
            f"({dict(label_counts)})."
        )
        return

    model = Pipeline([
        (
            "vectorizer",
            TfidfVectorizer(
                analyzer="char_wb",
                ngram_range=(2, 5),
                lowercase=True,
                sublinear_tf=True,
                min_df=1,
            ),
        ),
        (
            "classifier",
            LogisticRegression(
                max_iter=2000,
                class_weight="balanced",
                random_state=42,
            ),
        ),
    ])

    model.fit(X, y)

    output_file = os.path.join(
        MODEL_DIR,
        f"{field}_model.joblib"
    )

    joblib.dump(model, output_file)

    print(f"\n{field.upper()} MODEL")
    print(f"Verified examples: {len(X)}")
    print(f"Distinct labels: {len(label_counts)}")
    print(f"Label distribution: {dict(label_counts)}")
    print(f"Saved: {output_file}")


def main():
    print("Loading training data...")

    records = load_training_data()

    # Remove old models first, including models trained by the old script.
    for field in FIELDS:
        remove_old_model(field)

    historical_count = sum(
        1 for item in records
        if item.get("source") == "mongodb_order"
    )

    verified_count = sum(
        1 for item in records
        if item.get("source") == "verified_correction"
        and item.get("verified") is True
    )

    print(f"Total exported records: {len(records)}")
    print(f"Historical records excluded: {historical_count}")
    print(f"Verified correction records: {verified_count}")

    if verified_count == 0:
        print(
            "\nNo verified corrections available. "
            "No models were trained."
        )
        return

    for field in FIELDS:
        train_field(records, field)

    print("\nTraining process completed.")


if __name__ == "__main__":
    main()
