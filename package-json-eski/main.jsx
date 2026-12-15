
import React from "react";
import ReactDOM from "react-dom/client";
import "./style.css";

function App() {
  return (
      <div className="app">
            <aside className="sidebar">
                    <h1>ELS</h1>
                            <p>EUROPE LOGISTIC SERVICE</p>
                                    <nav>
                                              <div className="active">Genel Bakış</div>
                                                        <div>Taşımalar</div>
                                                                  <div>Taşıyıcı Firmalar</div>
                                                                            <div>Sürücüler</div>
                                                                                      <div>Araçlar</div>
                                                                                                <div>Belgeler</div>
                                                                                                          <div>Ödemeler</div>
                                                                                                                    <div>Ayarlar</div>
                                                                                                                            </nav>
                                                                                                                                  </aside>

                                                                                                                                        <main className="content">
                                                                                                                                                <h2>ELS Yönetim Paneli</h2>
                                                                                                                                                        <p>EUROPE LOGISTIC SERVICE</p>

                                                                                                                                                                <section className="stats">
                                                                                                                                                                          <div><span>Toplam Taşıma</span><strong>0</strong></div>
                                                                                                                                                                                    <div><span>Aktif Taşımalar</span><strong>0</strong></div>
                                                                                                                                                                                              <div><span>Taşıyıcı Firmalar</span><strong>0</strong></div>
                                                                                                                                                                                                        <div><span>Sürücüler</span><strong>0</strong></div>
                                                                                                                                                                                                                </section>

                                                                                                                                                                                                                        <section className="panel">
                                                                                                                                                                                                                                  <h3>Son İşlemler</h3>
                                                                                                                                                                                                                                            <p>Henüz işlem bulunmuyor.</p>
                                                                                                                                                                                                                                                    </section>
                                                                                                                                                                                                                                                          </main>
                                                                                                                                                                                                                                                              </div>
                                                                                                                                                                                                                                                                );
                                                                                                                                                                                                                                                                }

                                                                                                                                                                                                                                                                ReactDOM.createRoot(document.getElementById("root")).render(<App />);
                                                                                                                                                                                                                                                                