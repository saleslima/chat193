import { get, ref } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { database } from './firebase-config.js';
import { state, setSelectedRole, SUPERVISOR_PASSWORDS } from './state.js';
import * as UI from './ui.js';
import * as Auth from './auth.js';
import * as Chat from './chat.js';

// Init UI
UI.showChatOverlay();

// Event Listeners

UI.elements.userRoleSelect.addEventListener("change", (e) => {
  const role = e.target.value;
  setSelectedRole(role);
  
  if (role) {
    UI.elements.paSection.classList.remove("hidden");
    UI.populatePASelect(role);
    UI.elements.detailsSection.classList.remove("hidden");

    if (role === "supervisao_civil") {
      UI.elements.supervisorPasswordSection.classList.remove("hidden");
      UI.elements.passwordHint.textContent = "Senha: SUPERCIV";
    } else if (role === "supervisao_militar") {
      UI.elements.supervisorPasswordSection.classList.remove("hidden");
      UI.elements.passwordHint.textContent = "Senha: SUPERMIL";
    } else if (role === "supervisao_cobom") {
      UI.elements.supervisorPasswordSection.classList.remove("hidden");
      UI.elements.passwordHint.textContent = "Senha: SUPERCOBOM";
    } else {
      UI.elements.supervisorPasswordSection.classList.add("hidden");
      UI.elements.passwordHint.textContent = "";
    }
  }
});

UI.elements.startChatBtn.addEventListener("click", async () => {
  const name = UI.elements.userNameInput.value.trim();
  const pa = UI.elements.userPAInput.value.trim();

  if (!state.selectedRole) {
    alert("Por favor, selecione um perfil.");
    return;
  }

  if (!pa) {
    alert("Por favor, digite seu P.A.");
    return;
  }

  if (!name) {
    alert("Por favor, digite seu nome.");
    return;
  }

  // Check if PA is already in use
  try {
    const userSnapshot = await get(ref(database, `users/${pa}`));
    if (userSnapshot.exists()) {
      alert(`O P.A. ${pa} já está em uso por outro usuário.`);
      return;
    }
  } catch (error) {
    console.error("Erro ao verificar usuário:", error);
    alert("Erro de conexão. Tente novamente.");
    return;
  }

  if (["supervisao_civil", "supervisao_militar", "supervisao_cobom"].includes(state.selectedRole)) {
    const password = UI.elements.supervisorPasswordInput.value.trim();
    if (password.toLowerCase() !== SUPERVISOR_PASSWORDS[state.selectedRole].toLowerCase()) {
      alert("Senha incorreta. A senha correta é: " + SUPERVISOR_PASSWORDS[state.selectedRole].toUpperCase());
      return;
    }
  }

  await Auth.enterChat(name, pa, state.selectedRole);
});

UI.elements.chatCloseBtn.addEventListener("click", Auth.logout);

UI.elements.logoutBtn.addEventListener("click", Auth.logout);

UI.elements.clearChatBtn.addEventListener("click", () => {
  UI.clearMessages(); // Only clears from screen, not from database
});

UI.elements.chatMinimizeBtn.addEventListener("click", UI.hideChatOverlay);
UI.elements.floatingChatBtn.addEventListener("click", UI.showChatOverlay);

UI.elements.messageForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = UI.elements.messageInput.value.trim().toUpperCase();
  const imageFile = UI.elements.imageInput.files[0];
  
  await Chat.sendMessage(text, imageFile);
  
  UI.elements.messageInput.value = "";
  UI.elements.imageInput.value = "";
});

let currentBroadcastTarget = null;

// Listener for Target Selection to sync with filter
if (UI.elements.targetSelect) {
  UI.elements.targetSelect.addEventListener("change", (e) => {
     const value = e.target.value;
     
     if (value === 'all' || value === 'broadcast_atendentes') {
       // Broadcast mode: Open modal
       currentBroadcastTarget = value;
       UI.setChatFilter(null); // Clear any filter (also resets dropdown to empty/select...)
       UI.showBroadcastModal();
     } else if (value) {
       // Target specific user: Filter view and lock selection
       UI.setChatFilter(value);
     } else {
       // Reset
       UI.setChatFilter(null);
     }
  });
}

if (UI.elements.resetFilterBtn) {
  UI.elements.resetFilterBtn.addEventListener("click", () => {
    UI.setChatFilter(null);
  });
}

if (UI.elements.confirmBroadcastBtn) {
  UI.elements.confirmBroadcastBtn.addEventListener("click", async () => {
    const text = UI.elements.broadcastMessageInput.value.trim().toUpperCase();
    if (!text) {
      alert("Por favor, digite a mensagem.");
      return;
    }
    
    // Disable button to prevent double send
    UI.elements.confirmBroadcastBtn.disabled = true;
    
    await Chat.sendMessage(text, null, currentBroadcastTarget);
    
    UI.elements.confirmBroadcastBtn.disabled = false;
    UI.elements.broadcastMessageInput.value = "";
    UI.hideBroadcastModal();
  });
}

if (UI.elements.cancelBroadcastBtn) {
  UI.elements.cancelBroadcastBtn.addEventListener("click", () => {
    UI.hideBroadcastModal();
    UI.elements.broadcastMessageInput.value = "";
    currentBroadcastTarget = null;
  });
}

// Request notification permission
if ('Notification' in window && Notification.permission === 'default') {
  Notification.requestPermission();
}

// Auto-login check
window.addEventListener('load', async () => {
  const savedSession = localStorage.getItem('chatUserSession');
  if (savedSession) {
    try {
      const session = JSON.parse(savedSession);
      if (session.name && session.pa && session.role) {
        await Auth.enterChat(session.name, session.pa, session.role);
      }
    } catch (e) {
      console.error("Erro ao restaurar sessão:", e);
      localStorage.removeItem('chatUserSession');
    }
  }
});

// Cleanup expired messages every 5 minutes
setInterval(() => {
  if (state.currentUser) {
    Chat.cleanupExpiredMessages();
  }
}, 5 * 60 * 1000);

// Sound alert controls
if (UI.elements.soundAlertToggle) {
  UI.elements.soundAlertToggle.addEventListener('change', (e) => {
    state.soundAlertEnabled = e.target.checked;
    UI.elements.soundAlertSettings.classList.toggle('hidden', !e.target.checked);
  });
}

if (UI.elements.soundAlertDelay) {
  UI.elements.soundAlertDelay.addEventListener('change', (e) => {
    state.soundAlertDelay = parseInt(e.target.value);
  });
}

// Audit modal
if (UI.elements.auditBtn) {
  UI.elements.auditBtn.addEventListener('click', () => {
    UI.elements.auditModal.classList.remove('hidden');
    UI.elements.auditPassword.value = '';
    UI.elements.auditFilters.classList.add('hidden');
    UI.elements.auditResults.classList.add('hidden');
  });
}

if (UI.elements.auditPassword) {
  UI.elements.auditPassword.addEventListener('input', (e) => {
    if (e.target.value.toLowerCase() === 'stqall') {
      UI.elements.auditFilters.classList.remove('hidden');
      
      // Set default date range to today
      const now = new Date();
      const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59);
      
      UI.elements.auditStartDate.valueAsDate = startOfDay;
      UI.elements.auditEndDate.valueAsDate = endOfDay;
    } else {
      UI.elements.auditFilters.classList.add('hidden');
    }
  });
}

// Store filtered messages globally for PDF generation
let currentAuditMessages = [];

if (UI.elements.generateAuditBtn) {
  UI.elements.generateAuditBtn.addEventListener('click', async () => {
    const startDate = new Date(UI.elements.auditStartDate.value).getTime();
    const endDate = new Date(UI.elements.auditEndDate.value).getTime();
    const supervisorType = UI.elements.auditSupervisorType.value;
    const paFilter = UI.elements.auditPA.value.trim();
    
    if (!startDate || !endDate) {
      alert('Por favor, selecione o período.');
      return;
    }
    
    if (endDate < startDate) {
      alert('A data final deve ser posterior à data inicial.');
      return;
    }
    
    // Fetch all messages from Firebase
    const { get, ref } = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js");
    const { database } = await import('./firebase-config.js');
    
    const messagesRef = ref(database, 'messages');
    const snapshot = await get(messagesRef);
    
    const allMessages = [];
    snapshot.forEach((childSnapshot) => {
      allMessages.push({
        id: childSnapshot.key,
        ...childSnapshot.val()
      });
    });
    
    console.log('Total messages in database:', allMessages.length);
    
    // Filter messages - improved logic
    let filteredMessages = allMessages.filter(msg => {
      if (!msg.timestamp) return false;
      
      const msgTime = new Date(msg.timestamp).getTime();
      if (msgTime < startDate || msgTime > endDate) return false;
      
      // If supervisor type is selected, filter by it
      if (supervisorType) {
        const isSupervisorMessage = msg.fromRole === supervisorType;
        const isToSupervisor = msg.supervisorType === supervisorType;
        
        if (!isSupervisorMessage && !isToSupervisor) {
          return false;
        }
      }
      
      // If PA filter is set, filter by it
      if (paFilter) {
        const paMatch = msg.from === paFilter || msg.target === paFilter;
        if (!paMatch) return false;
      }
      
      return true;
    });
    
    console.log('Filtered messages:', filteredMessages.length);
    currentAuditMessages = filteredMessages;
    
    // Sort by timestamp
    filteredMessages.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
    
    // Generate HTML report
    let reportHTML = `
<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Relatório de Auditoria</title>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Inter', sans-serif;
      background: #f9fafb;
      padding: 40px 20px;
      color: #111827;
    }
    .container {
      max-width: 900px;
      margin: 0 auto;
      background: white;
      border-radius: 16px;
      box-shadow: 0 4px 6px rgba(0,0,0,0.1);
      padding: 40px;
    }
    .header {
      border-bottom: 3px solid #10b981;
      padding-bottom: 20px;
      margin-bottom: 30px;
    }
    h1 {
      font-size: 28px;
      font-weight: 700;
      color: #10b981;
      margin-bottom: 12px;
    }
    .info {
      font-size: 14px;
      color: #6b7280;
      line-height: 1.8;
    }
    .info strong { color: #374151; }
    .conversation-group {
      margin-bottom: 32px;
      padding: 20px;
      background: #ecfdf5;
      border-radius: 12px;
      border: 2px solid #10b981;
    }
    .conversation-title {
      font-size: 16px;
      font-weight: 700;
      color: #059669;
      margin-bottom: 16px;
    }
    .message {
      background: white;
      padding: 16px;
      border-radius: 8px;
      margin-bottom: 12px;
      border-left: 4px solid #10b981;
    }
    .message-header {
      font-size: 12px;
      font-weight: 700;
      color: #374151;
      margin-bottom: 8px;
    }
    .message-body {
      font-size: 14px;
      color: #111827;
      margin-bottom: 6px;
      line-height: 1.5;
    }
    .message-meta {
      font-size: 11px;
      color: #6b7280;
    }
    .no-results {
      text-align: center;
      padding: 60px 20px;
      color: #9ca3af;
      font-size: 16px;
    }
    .print-btn {
      position: fixed;
      bottom: 30px;
      right: 30px;
      padding: 14px 24px;
      background: #059669;
      color: white;
      border: none;
      border-radius: 999px;
      font-weight: 600;
      font-size: 14px;
      cursor: pointer;
      box-shadow: 0 4px 12px rgba(5,150,105,0.3);
      transition: all 0.2s;
    }
    .print-btn:hover {
      background: #047857;
      transform: translateY(-2px);
    }
    @media print {
      body { background: white; padding: 0; }
      .container { box-shadow: none; padding: 20px; }
      .print-btn { display: none; }
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>📋 Relatório de Auditoria</h1>
      <div class="info">
        <p><strong>Período:</strong> ${new Date(startDate).toLocaleDateString('pt-BR')} - ${new Date(endDate).toLocaleDateString('pt-BR')}</p>
        ${supervisorType ? `<p><strong>Tipo de Supervisão:</strong> ${UI.elements.auditSupervisorType.options[UI.elements.auditSupervisorType.selectedIndex].text}</p>` : ''}
        ${paFilter ? `<p><strong>P.A:</strong> ${paFilter}</p>` : ''}
        <p><strong>Total de mensagens:</strong> ${filteredMessages.length}</p>
        <p><strong>Gerado em:</strong> ${new Date().toLocaleString('pt-BR')}</p>
      </div>
    </div>
`;
    
    if (filteredMessages.length === 0) {
      reportHTML += '<div class="no-results">Nenhuma mensagem encontrada para os critérios selecionados.</div>';
    } else {
      if (!paFilter && supervisorType) {
        // Group by PA conversation when no specific PA filter
        const conversationsByPA = {};
        
        filteredMessages.forEach(msg => {
          let paKey = null;
          if (msg.fromRole === supervisorType) {
            if (msg.target && msg.target !== 'all' && msg.target !== 'broadcast_atendentes') {
              paKey = msg.target;
            }
          } else if (msg.supervisorType === supervisorType) {
            paKey = msg.from;
          }
          
          if (paKey) {
            if (!conversationsByPA[paKey]) {
              conversationsByPA[paKey] = [];
            }
            conversationsByPA[paKey].push(msg);
          }
        });
        
        Object.keys(conversationsByPA).sort().forEach(pa => {
          reportHTML += `<div class="conversation-group">
            <div class="conversation-title">Conversa com P.A ${pa}</div>`;
          
          conversationsByPA[pa].forEach(msg => {
            const date = new Date(msg.timestamp);
            const dateStr = `${date.toLocaleDateString('pt-BR')} ${date.toLocaleTimeString('pt-BR')}`;
            const isSupervisorMsg = msg.fromRole === supervisorType;
            
            reportHTML += `<div class="message">
              <div class="message-header">${dateStr} - ${isSupervisorMsg ? 'SUPERVISOR' : 'ATENDENTE'} (${msg.fromName || 'Usuário'})</div>
              <div class="message-body">${msg.text || '[Imagem]'}</div>
            </div>`;
          });
          
          reportHTML += '</div>';
        });
      } else {
        // Display individual messages
        filteredMessages.forEach(msg => {
          const date = new Date(msg.timestamp);
          const dateStr = `${date.toLocaleDateString('pt-BR')} ${date.toLocaleTimeString('pt-BR')}`;
          const targetText = msg.target === 'all' ? 'TODOS' : 
                           msg.target === 'broadcast_atendentes' ? 'TODOS ATENDENTES' :
                           msg.targetName ? `${msg.targetName} (P.A ${msg.target})` : `P.A ${msg.target}`;
          
          reportHTML += `<div class="message">
            <div class="message-header">${msg.fromName || 'Usuário'} (P.A ${msg.from}) → ${targetText}</div>
            <div class="message-body">${msg.text || '[Imagem]'}</div>
            <div class="message-meta">${dateStr}${msg.readBy && msg.readBy.length > 0 ? ` • Lida por: ${msg.readBy.join(', ')}` : ''}</div>
          </div>`;
        });
      }
    }
    
    reportHTML += `
  </div>
  <button class="print-btn" onclick="window.print()">🖨️ Imprimir Relatório</button>
</body>
</html>`;
    
    // Open in new tab
    const newWindow = window.open('', '_blank');
    if (newWindow) {
      newWindow.document.write(reportHTML);
      newWindow.document.close();
    } else {
      alert('Por favor, permita pop-ups para visualizar o relatório.');
    }
  });
}

// PDF Generation
const generatePdfBtn = document.getElementById('generatePdfBtn');
if (generatePdfBtn) {
  generatePdfBtn.addEventListener('click', async () => {
    if (currentAuditMessages.length === 0) {
      alert('Nenhuma mensagem para gerar PDF.');
      return;
    }
    
    // Import jsPDF from CDN
    const jsPDF = (await import('https://cdn.jsdelivr.net/npm/jspdf@2.5.1/+esm')).default;
    
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 15;
    const maxWidth = pageWidth - (margin * 2);
    let yPosition = margin;
    
    // Title
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.text('Relatório de Auditoria', margin, yPosition);
    yPosition += 10;
    
    // Date range
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    const startDate = new Date(UI.elements.auditStartDate.value);
    const endDate = new Date(UI.elements.auditEndDate.value);
    doc.text(`Período: ${startDate.toLocaleDateString('pt-BR')} - ${endDate.toLocaleDateString('pt-BR')}`, margin, yPosition);
    yPosition += 7;
    
    if (UI.elements.auditSupervisorType.value) {
      const supType = UI.elements.auditSupervisorType.options[UI.elements.auditSupervisorType.selectedIndex].text;
      doc.text(`Tipo: ${supType}`, margin, yPosition);
      yPosition += 7;
    }
    
    if (UI.elements.auditPA.value.trim()) {
      doc.text(`P.A: ${UI.elements.auditPA.value.trim()}`, margin, yPosition);
      yPosition += 7;
    }
    
    doc.text(`Total de mensagens: ${currentAuditMessages.length}`, margin, yPosition);
    yPosition += 10;
    
    // Messages
    const sortedMessages = [...currentAuditMessages].sort((a, b) => 
      new Date(a.timestamp) - new Date(b.timestamp)
    );
    
    doc.setFontSize(9);
    
    sortedMessages.forEach((msg, index) => {
      // Check if we need a new page
      if (yPosition > pageHeight - 30) {
        doc.addPage();
        yPosition = margin;
      }
      
      const date = new Date(msg.timestamp);
      const dateStr = `${date.toLocaleDateString('pt-BR')} ${date.toLocaleTimeString('pt-BR')}`;
      
      doc.setFont('helvetica', 'bold');
      const header = `[${dateStr}] ${msg.fromName || 'Usuário'} (P.A ${msg.from})`;
      const headerLines = doc.splitTextToSize(header, maxWidth);
      doc.text(headerLines, margin, yPosition);
      yPosition += headerLines.length * 5;
      
      doc.setFont('helvetica', 'normal');
      const messageText = msg.text || '[Imagem]';
      const messageLines = doc.splitTextToSize(`→ ${messageText}`, maxWidth);
      doc.text(messageLines, margin, yPosition);
      yPosition += messageLines.length * 5;
      
      if (msg.target) {
        const target = msg.target === 'all' ? 'TODOS' : 
                       msg.target === 'broadcast_atendentes' ? 'TODOS ATENDENTES' :
                       `P.A ${msg.target}`;
        doc.setFont('helvetica', 'italic');
        doc.text(`Para: ${target}`, margin, yPosition);
        yPosition += 5;
      }
      
      yPosition += 3; // Space between messages
    });
    
    // Save PDF
    const filename = `relatorio_${startDate.toISOString().split('T')[0]}_${endDate.toISOString().split('T')[0]}.pdf`;
    doc.save(filename);
  });
}

if (UI.elements.closeAuditResultsBtn) {
  UI.elements.closeAuditResultsBtn.addEventListener('click', () => {
    UI.elements.auditResults.classList.add('hidden');
  });
}

if (UI.elements.cancelAuditBtn) {
  UI.elements.cancelAuditBtn.addEventListener('click', () => {
    UI.elements.auditModal.classList.add('hidden');
  });
}