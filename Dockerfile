# Resmi hafif Python imajını kullan
FROM python:3.10-slim

# Çalışma dizinini ayarla
WORKDIR /app

# Gerekli kütüphane dosyasını kopyala ve yükle
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Proje dosyalarını ve TDK sözlüğünü konteynere kopyala
COPY . .

# FastAPI uygulamasının çalışacağı portu belirt
EXPOSE 8000

# Uygulamayı tüm ağ arayüzlerinden (0.0.0.0) erişilebilir şekilde başlat
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
