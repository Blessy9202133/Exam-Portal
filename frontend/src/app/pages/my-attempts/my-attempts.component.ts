import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { ExamService } from '../../services/exam.service';
import { AuthService } from '../../services/auth.service';
import { downloadCertificatePng, resolveMediaUrl } from '../../utils/certificateGenerator';

@Component({
  selector: 'app-my-attempts',
  standalone: true,
  imports: [CommonModule, RouterModule],
  template: `
    <div class="container py-4">
      <div class="d-flex align-items-center justify-content-between mb-4">
        <div>
          <h3 class="fw-bold mb-1">My Exam Attempt History</h3>
          <p class="text-muted small mb-0">Track all your competitive exam performances, scores, and certificates</p>
        </div>
        <a routerLink="/exam" class="btn btn-primary fw-semibold">
          <i class="bi bi-plus-lg me-1"></i> Take New Exam
        </a>
      </div>

      <div class="card border-0 shadow-sm rounded-4" *ngIf="!isLoading">
        <div class="card-body p-0">
          <div class="table-responsive">
            <table class="table table-hover align-middle mb-0">
              <thead class="bg-light">
                <tr>
                  <th class="ps-4">Date & Time</th>
                  <th>Department</th>
                  <th>Level</th>
                  <th>Score</th>
                  <th>Percentage</th>
                  <th>Status</th>
                  <th>Certificate</th>
                  <th class="pe-4 text-end">Action</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let attempt of attempts">
                  <td class="ps-4">
                    <div class="fw-semibold">{{ attempt.completedAt | date: 'mediumDate' }}</div>
                    <small class="text-muted">{{ attempt.completedAt | date: 'shortTime' }}</small>
                  </td>
                  <td><span class="badge bg-primary">{{ attempt.department }}</span></td>
                  <td><span class="badge bg-info text-dark">{{ attempt.level }}</span></td>
                  <td class="fw-bold fs-6">{{ attempt.score }} / {{ attempt.totalQuestions }}</td>
                  <td>
                    <div class="fw-semibold">{{ attempt.percentage }}%</div>
                  </td>
                  <td>
                    <span
                      class="badge px-3 py-1.5"
                      [ngClass]="attempt.status === 'PASSED' ? 'bg-success' : 'bg-danger'"
                    >
                      {{ attempt.status }}
                    </span>
                  </td>
                  <td>
                    <span *ngIf="attempt.status !== 'PASSED'" class="text-muted small">
                      Not Eligible
                    </span>
                    <span *ngIf="attempt.status === 'PASSED' && !attempt.certificateApproved" class="badge bg-secondary-subtle text-secondary border">
                      <i class="bi bi-hourglass-split me-1"></i>Pending Approval
                    </span>
                    <div *ngIf="attempt.status === 'PASSED' && attempt.certificateApproved" class="d-flex flex-wrap align-items-center gap-1">
                      <button
                        *ngIf="!attempt.certificatePhotoUrl"
                        class="btn btn-warning btn-sm text-dark fw-semibold"
                        (click)="openPhotoModal(attempt)"
                      >
                        <i class="bi bi-camera-fill me-1"></i> Upload Photo
                      </button>
                      <span
                        *ngIf="attempt.certificatePhotoUrl && !isHodOrAdmin"
                        class="badge bg-success-subtle text-success border border-success-subtle px-2 py-1"
                      >
                        <i class="bi bi-check-circle-fill me-1"></i>Photo Saved
                      </span>
                      <button
                        *ngIf="attempt.certificatePhotoUrl && isHodOrAdmin"
                        class="btn btn-success btn-sm fw-semibold"
                        (click)="downloadCertificate(attempt)"
                      >
                        <i class="bi bi-download me-1"></i> Download Certificate
                      </button>
                      <button
                        *ngIf="attempt.certificatePhotoUrl"
                        class="btn btn-outline-secondary btn-sm"
                        (click)="openPhotoModal(attempt)"
                        title="Change Photo"
                      >
                        <i class="bi bi-camera"></i>
                      </button>
                    </div>
                  </td>
                  <td class="pe-4 text-end">
                    <a [routerLink]="['/result', attempt._id]" class="btn btn-outline-primary btn-sm">
                      View Report <i class="bi bi-chevron-right ms-1"></i>
                    </a>
                  </td>
                </tr>
                <tr *ngIf="attempts.length === 0">
                  <td colspan="8" class="text-center py-5 text-muted">
                    <i class="bi bi-journal-x fs-1 d-block mb-2"></i>
                    No exam attempts found yet. Click "Take New Exam" to begin.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="text-center py-5" *ngIf="isLoading">
        <div class="spinner-border text-primary"></div>
      </div>

      <!-- Certificate Photo Upload Modal -->
      <div class="modal fade show d-block bg-dark bg-opacity-50" tabIndex="-1" *ngIf="showPhotoModal" style="z-index: 1060;">
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content rounded-4 border-0 shadow-lg">
            <div class="modal-header bg-primary text-white py-3 px-4 rounded-top-4">
              <h5 class="modal-title fw-bold fs-6 d-flex align-items-center gap-2">
                <i class="bi bi-person-badge-fill fs-5"></i>
                Upload Photo for Certificate
              </h5>
              <button type="button" class="btn-close btn-close-white" (click)="closePhotoModal()"></button>
            </div>
            <div class="modal-body p-4">
              <p class="small text-muted mb-3">
                Your Reporting Manager / Admin has approved your certificate for
                <strong>{{ selectedAttempt?.department }} ({{ selectedAttempt?.level }})</strong>.
                Please upload your passport/profile photo to include on the certificate.
              </p>

              <div *ngIf="photoSuccessMsg" class="alert alert-success py-2 px-3 small">
                <i class="bi bi-check-circle-fill me-1"></i>{{ photoSuccessMsg }}
              </div>
              <div *ngIf="photoErrMsg" class="alert alert-danger py-2 px-3 small">
                <i class="bi bi-exclamation-triangle-fill me-1"></i>{{ photoErrMsg }}
              </div>

              <div class="text-center mb-3" *ngIf="photoPreviewUrl || selectedAttempt?.certificatePhotoUrl">
                <img
                  [src]="photoPreviewUrl || getMediaUrl(selectedAttempt?.certificatePhotoUrl)"
                  class="rounded-3 border shadow-xs"
                  style="width: 130px; height: 155px; object-fit: cover;"
                  alt="Candidate Photo Preview"
                />
              </div>

              <div class="mb-3">
                <label class="form-label fw-semibold small">Select Photo (.jpg, .png, .webp)</label>
                <input type="file" class="form-control form-control-sm" accept="image/*" (change)="onPhotoSelected($event)" />
              </div>

              <div class="d-flex justify-content-end gap-2 pt-2 border-top">
                <button type="button" class="btn btn-outline-secondary btn-sm px-3" (click)="closePhotoModal()">
                  Cancel
                </button>
                <button
                  type="button"
                  class="btn btn-primary btn-sm px-4 fw-bold"
                  [disabled]="!selectedPhotoFile || isUploadingPhoto"
                  (click)="uploadPhoto()"
                >
                  <span *ngIf="isUploadingPhoto" class="spinner-border spinner-border-sm me-1"></span>
                  <span>{{ isUploadingPhoto ? 'Uploading...' : 'Save Photo' }}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `
})
export class MyAttemptsComponent implements OnInit {
  isLoading = true;
  attempts: any[] = [];

  showPhotoModal = false;
  selectedAttempt: any = null;
  selectedPhotoFile: File | null = null;
  photoPreviewUrl = '';
  isUploadingPhoto = false;
  photoSuccessMsg = '';
  photoErrMsg = '';

  constructor(
    private examService: ExamService,
    private authService: AuthService,
    private cdr: ChangeDetectorRef
  ) {}

  get isHodOrAdmin(): boolean {
    const role = this.authService.getStoredEmployee()?.role;
    return role === 'ADMIN' || role === 'SUPER_ADMIN' || role === 'HOD';
  }

  ngOnInit(): void {
    this.loadAttempts();
  }

  loadAttempts(): void {
    this.examService.getMyAttempts().subscribe({
      next: (res) => {
        this.attempts = res || [];
        this.isLoading = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Error loading attempts:', err);
        this.isLoading = false;
        this.cdr.detectChanges();
      },
    });
  }

  getMediaUrl(url?: string): string {
    return resolveMediaUrl(url);
  }

  openPhotoModal(attempt: any): void {
    this.selectedAttempt = attempt;
    this.selectedPhotoFile = null;
    this.photoPreviewUrl = '';
    this.photoSuccessMsg = '';
    this.photoErrMsg = '';
    this.showPhotoModal = true;
  }

  closePhotoModal(): void {
    this.showPhotoModal = false;
    this.selectedAttempt = null;
    this.selectedPhotoFile = null;
    this.photoPreviewUrl = '';
  }

  onPhotoSelected(event: any): void {
    const file = event.target.files?.[0];
    if (file && file.type.startsWith('image/')) {
      this.selectedPhotoFile = file;
      this.photoErrMsg = '';
      const reader = new FileReader();
      reader.onload = () => {
        this.photoPreviewUrl = String(reader.result || '');
        this.cdr.detectChanges();
      };
      reader.readAsDataURL(file);
    } else {
      this.selectedPhotoFile = null;
      this.photoErrMsg = 'Please select a valid image file (JPG, PNG, WEBP).';
    }
  }

  uploadPhoto(): void {
    if (!this.selectedAttempt || !this.selectedPhotoFile) return;
    this.isUploadingPhoto = true;
    this.photoErrMsg = '';
    this.photoSuccessMsg = '';

    this.examService.uploadCertificatePhoto(this.selectedAttempt._id, this.selectedPhotoFile).subscribe({
      next: (res) => {
        this.isUploadingPhoto = false;
        this.photoSuccessMsg = res.message || 'Photo uploaded successfully!';
        this.selectedAttempt.certificatePhotoUrl = res.certificatePhotoUrl;
        this.cdr.detectChanges();
        setTimeout(() => {
          this.closePhotoModal();
          this.cdr.detectChanges();
        }, 1000);
      },
      error: (err) => {
        this.isUploadingPhoto = false;
        this.photoErrMsg = err.error?.message || 'Failed to upload photo.';
        this.cdr.detectChanges();
      },
    });
  }

  downloadCertificate(attempt: any): void {
    downloadCertificatePng(attempt);
  }
}
