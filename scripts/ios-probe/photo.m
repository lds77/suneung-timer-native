// 아이폰 새 판에서 사진 고르기 라이브러리의 부름이 예외를 내는지 본다. 앱을 만들지 않고 모의 아이폰에서 이 파일만 돌린다
// 가) expo-image-picker 56의 MediaHandler.swift — canLoadObject(ofClass: PHLivePhoto.self)
// 나) expo-image-manipulator 56의 ImageFixOrientationTransformer.swift — 10비트 사진으로 CGContext 만들기
#import <UIKit/UIKit.h>
#import <Photos/Photos.h>
#import <PhotosUI/PhotosUI.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>

static void ask(const char *name, NSItemProvider *p) {
  @try {
    printf("  %s · canLoadObject(PHLivePhoto) = %d\n", name, [p canLoadObjectOfClass:PHLivePhoto.class]);
  } @catch (NSException *e) {
    printf("  %s · canLoadObject(PHLivePhoto) EXCEPTION %s: %s\n", name, e.name.UTF8String, e.reason.UTF8String);
  }
  @try {
    printf("  %s · hasItemConforming(livePhoto) = %d\n", name, [p hasItemConformingToTypeIdentifier:UTTypeLivePhoto.identifier]);
    printf("  %s · hasItemConforming(image) = %d\n", name, [p hasItemConformingToTypeIdentifier:UTTypeImage.identifier]);
    printf("  %s · canLoadObject(UIImage) = %d\n", name, [p canLoadObjectOfClass:UIImage.class]);
  } @catch (NSException *e) {
    printf("  %s · other EXCEPTION %s: %s\n", name, e.name.UTF8String, e.reason.UTF8String);
  }
}

int main(void) {
  @autoreleasepool {
    setvbuf(stdout, NULL, _IONBF, 0);
    printf("== %s\n", NSProcessInfo.processInfo.operatingSystemVersionString.UTF8String);
    @try {
      printf("  PHLivePhoto reads: %s\n", [[PHLivePhoto readableTypeIdentifiersForItemProvider] componentsJoinedByString:@", "].UTF8String);
    } @catch (NSException *e) {
      printf("  PHLivePhoto reads EXCEPTION %s: %s\n", e.name.UTF8String, e.reason.UTF8String);
    }

    NSItemProvider *jpeg = [NSItemProvider new];
    [jpeg registerDataRepresentationForTypeIdentifier:UTTypeJPEG.identifier visibility:NSItemProviderRepresentationVisibilityAll loadHandler:^NSProgress *(void (^done)(NSData *, NSError *)) { done([NSData data], nil); return nil; }];
    ask("jpeg", jpeg);
    NSItemProvider *heic = [NSItemProvider new];
    [heic registerDataRepresentationForTypeIdentifier:UTTypeHEIC.identifier visibility:NSItemProviderRepresentationVisibilityAll loadHandler:^NSProgress *(void (^done)(NSData *, NSError *)) { done([NSData data], nil); return nil; }];
    [heic registerDataRepresentationForTypeIdentifier:UTTypeJPEG.identifier visibility:NSItemProviderRepresentationVisibilityAll loadHandler:^NSProgress *(void (^done)(NSData *, NSError *)) { done([NSData data], nil); return nil; }];
    ask("heic+jpeg", heic);

    CGColorSpaceRef p3 = CGColorSpaceCreateWithName(kCGColorSpaceDisplayP3);
    for (int bits = 8; bits <= 16; bits += 2) {
      CGContextRef c = CGBitmapContextCreate(NULL, 60, 40, bits, 0, p3, (CGBitmapInfo)kCGImageAlphaPremultipliedLast);
      printf("  CGContext %d bits = %s\n", bits, c ? "ok" : "NULL");
      if (c) CGContextRelease(c);
    }
    CGColorSpaceRelease(p3);
  }
  return 0;
}
