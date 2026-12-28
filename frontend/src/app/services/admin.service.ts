import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { AuthService } from './auth.service';

@Injectable({
  providedIn: 'root',
})
export class AdminService {
  
  public apiUrl: string = `${(window as any).runtimeConfig?.apiUrl || '/api'}/admin`;

  constructor(private http: HttpClient, private authService: AuthService) {}

  private getAuthHeaders(questionBankPassword?: string): HttpHeaders {
    const token = this.authService.getToken();
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
    };
    if (questionBankPassword) {
      headers['X-Question-Bank-Password'] = questionBankPassword;
    }
    return new HttpHeaders(headers);
  }

  getStats(): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}/stats`, { headers: this.getAuthHeaders() });
  }

  getAllAttempts(): Observable<any[]> {
    return this.http.get<any[]>(`${this.apiUrl}/attempts`, { headers: this.getAuthHeaders() });
  }

  verifyQuestionBankPassword(questionBankPassword: string): Observable<any> {
    return this.http.post<any>(
      `${this.apiUrl}/question-bank/verify-password`,
      {},
      { headers: this.getAuthHeaders(questionBankPassword) }
    );
  }

  downloadExcelTemplate(department: string = 'I&C', questionBankPassword: string = ''): Observable<Blob> {
    const encodedDept = encodeURIComponent(department);
    return this.http.get(`${this.apiUrl}/template/excel?department=${encodedDept}`, {
      headers: this.getAuthHeaders(questionBankPassword),
      responseType: 'blob',
    });
  }

  downloadWordTemplate(department: string = 'I&C', questionBankPassword: string = ''): Observable<Blob> {
    const encodedDept = encodeURIComponent(department);
    return this.http.get(`${this.apiUrl}/template/word?department=${encodedDept}`, {
      headers: this.getAuthHeaders(questionBankPassword),
      responseType: 'blob',
    });
  }

  exportQuestionsData(department: string = 'I&C', questionBankPassword: string = ''): Observable<Blob> {
    const encodedDept = encodeURIComponent(department);
    return this.http.get(`${this.apiUrl}/export-questions?department=${encodedDept}`, {
      headers: this.getAuthHeaders(questionBankPassword),
      responseType: 'blob',
    });
  }

  uploadTemplateFile(
    file: File,
    department: string,
    mode: 'REPLACE' | 'APPEND' = 'REPLACE',
    questionBankPassword: string = '',
    images: File[] = []
  ): Observable<any> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('department', department);
    formData.append('mode', mode);
    for (const img of images) {
      formData.append('images', img, img.name);
    }

    return this.http.post<any>(`${this.apiUrl}/upload-template`, formData, {
      headers: this.getAuthHeaders(questionBankPassword),
    });
  }

  getEmployees(): Observable<any[]> {
    return this.http.get<any[]>(`${this.apiUrl}/employees`, { headers: this.getAuthHeaders() });
  }

  createEmployee(employeeData: any): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/employees`, employeeData, {
      headers: this.getAuthHeaders(),
    });
  }

  updateEmployee(id: string, employeeData: any): Observable<any> {
    return this.http.put<any>(`${this.apiUrl}/employees/${id}`, employeeData, {
      headers: this.getAuthHeaders(),
    });
  }

  deleteEmployee(id: string): Observable<any> {
    return this.http.delete<any>(`${this.apiUrl}/employees/${id}`, {
      headers: this.getAuthHeaders(),
    });
  }

  downloadEmployeeTemplate(): Observable<Blob> {
    const token = this.authService.getToken();
    return this.http.get(`${this.apiUrl}/employees/template`, {
      headers: new HttpHeaders({ Authorization: `Bearer ${token}` }),
      responseType: 'blob',
    });
  }

  uploadEmployeeExcel(file: File): Observable<any> {
    const formData = new FormData();
    formData.append('file', file);

    return this.http.post<any>(`${this.apiUrl}/employees/bulk-upload`, formData, {
      headers: this.getAuthHeaders(),
    });
  }

  getExamAccessList(department?: string, status?: string, search?: string): Observable<any[]> {
    let params: string[] = [];
    if (department) params.push(`department=${encodeURIComponent(department)}`);
    if (status && status !== 'ALL') params.push(`status=${encodeURIComponent(status)}`);
    if (search) params.push(`search=${encodeURIComponent(search)}`);
    const qs = params.length > 0 ? `?${params.join('&')}` : '';
    return this.http.get<any[]>(`${this.apiUrl}/exam-access${qs}`, {
      headers: this.getAuthHeaders(),
    });
  }

  enableExamLinks(employeeIds: string[], remark?: string): Observable<any> {
    return this.http.post<any>(
      `${this.apiUrl}/exam-access/enable`,
      { employeeIds, remark },
      { headers: this.getAuthHeaders() }
    );
  }

  grantReattempt(employeeId: string | string[], remark?: string): Observable<any> {
    const body: any = Array.isArray(employeeId)
      ? { employeeIds: employeeId, remark }
      : { employeeId, remark };
    return this.http.post<any>(
      `${this.apiUrl}/exam-access/grant-reattempt`,
      body,
      { headers: this.getAuthHeaders() }
    );
  }

  revokeExamLink(employeeId: string | string[]): Observable<any> {
    const body: any = Array.isArray(employeeId)
      ? { employeeIds: employeeId }
      : { employeeId };
    return this.http.post<any>(
      `${this.apiUrl}/exam-access/revoke`,
      body,
      { headers: this.getAuthHeaders() }
    );
  }

  setCertificateApproval(attemptId: string, approved: boolean, certificateLevel?: string): Observable<any> {
    return this.http.post<any>(
      `${this.apiUrl}/attempts/${attemptId}/certificate-approval`,
      { approved, certificateLevel },
      { headers: this.getAuthHeaders() }
    );
  }

  exportExamResultsExcel(month?: string): Observable<Blob> {
    const qs = month && month !== 'all' ? `?month=${encodeURIComponent(month)}` : '';
    return this.http.get(`${this.apiUrl}/attempts/export${qs}`, {
      headers: this.getAuthHeaders(),
      responseType: 'blob',
    });
  }
}
